import { Hono } from "hono";
import type { AuthRequest } from "@cloudflare/workers-oauth-provider";

import {
  buildGoogleAuthorizeUrl,
  exchangeGoogleCode,
  getGoogleUserInfo,
} from "./google/oauth.js";
import type { Props } from "./types.js";

export const googleHandler = new Hono<{ Bindings: Env }>();

googleHandler.get("/", (c) =>
  c.text("slopcontext Google Docs MCP — connect at /mcp", 200),
);

googleHandler.get("/authorize", async (c) => {
  const oauthReqInfo = await c.env.OAUTH_PROVIDER.parseAuthRequest(c.req.raw);
  if (!oauthReqInfo.clientId) {
    return c.text("Invalid OAuth authorization request", 400);
  }

  const redirectUri = new URL("/callback", c.req.url).toString();
  const state = btoa(JSON.stringify(oauthReqInfo));
  const url = buildGoogleAuthorizeUrl({
    clientId: c.env.GOOGLE_CLIENT_ID,
    redirectUri,
    state,
  });
  return c.redirect(url);
});

googleHandler.get("/callback", async (c) => {
  const error = c.req.query("error");
  if (error) {
    return c.text(`Google OAuth error: ${error}`, 400);
  }

  const code = c.req.query("code");
  const stateParam = c.req.query("state");
  if (!code || !stateParam) return c.text("Missing code or state", 400);

  let oauthReqInfo: AuthRequest;
  try {
    oauthReqInfo = JSON.parse(atob(stateParam)) as AuthRequest;
  } catch {
    return c.text("Invalid state", 400);
  }
  if (!oauthReqInfo.clientId) return c.text("Invalid state (no client)", 400);

  const redirectUri = new URL("/callback", c.req.url).toString();
  const tokenResp = await exchangeGoogleCode({
    code,
    clientId: c.env.GOOGLE_CLIENT_ID,
    clientSecret: c.env.GOOGLE_CLIENT_SECRET,
    redirectUri,
  });

  if (!tokenResp.refresh_token) {
    // Google only returns refresh_token on first consent. If a user previously
    // approved this client without revoking, Google will silently skip it.
    // Point them at the revoke page so they can retry clean.
    return c.text(
      "Google did not return a refresh token. Revoke access at " +
        "https://myaccount.google.com/permissions and try again.",
      500,
    );
  }

  const userInfo = await getGoogleUserInfo(tokenResp.access_token);

  const props: Props = {
    googleSub: userInfo.sub,
    googleEmail: userInfo.email,
    googleRefreshToken: tokenResp.refresh_token,
    googleAccessToken: tokenResp.access_token,
    googleAccessTokenExpiresAt:
      Math.floor(Date.now() / 1000) + tokenResp.expires_in,
  };

  const { redirectTo } = await c.env.OAUTH_PROVIDER.completeAuthorization({
    request: oauthReqInfo,
    userId: userInfo.sub,
    metadata: { label: userInfo.email },
    scope: oauthReqInfo.scope,
    props,
  });

  return c.redirect(redirectTo);
});
