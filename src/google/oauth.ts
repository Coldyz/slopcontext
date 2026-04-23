import type { Props } from "../types.js";

const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/documents",
  "https://www.googleapis.com/auth/drive.file",
].join(" ");

const REFRESH_MARGIN_SECONDS = 60;

type GoogleTokenResponse = {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in: number;
  token_type: string;
  scope: string;
};

export function buildGoogleAuthorizeUrl(args: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    client_id: args.clientId,
    redirect_uri: args.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES,
    // access_type=offline + prompt=consent is the only reliable way to force
    // Google to return a refresh_token on every authorize.
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state: args.state,
  });
  return `${GOOGLE_AUTHORIZE_URL}?${params.toString()}`;
}

export async function exchangeGoogleCode(args: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<GoogleTokenResponse> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: args.code,
      client_id: args.clientId,
      client_secret: args.clientSecret,
      redirect_uri: args.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Google token exchange failed: ${res.status} ${await res.text()}`,
    );
  }
  return (await res.json()) as GoogleTokenResponse;
}

export async function refreshGoogleAccessToken(args: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<GoogleTokenResponse> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: args.refreshToken,
      client_id: args.clientId,
      client_secret: args.clientSecret,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    throw new Error(
      `Google refresh failed: ${res.status} ${await res.text()}`,
    );
  }
  return (await res.json()) as GoogleTokenResponse;
}

export async function getGoogleUserInfo(
  accessToken: string,
): Promise<{ sub: string; email: string }> {
  const res = await fetch(GOOGLE_USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Google userinfo failed: ${res.status}`);
  }
  const body = (await res.json()) as { sub: string; email: string };
  return { sub: body.sub, email: body.email };
}

// Called by workers-oauth-provider when an MCP client refreshes its access
// token. We piggy-back and refresh the Google access token at the same time
// so the next tool call has a valid credential without an extra roundtrip.
export async function googleTokenExchangeCallback(options: {
  grantType: "authorization_code" | "refresh_token";
  props: Props;
  env: Env;
}): Promise<
  | { accessTokenProps?: Props; newProps?: Props; accessTokenTTL?: number }
  | undefined
> {
  if (options.grantType !== "refresh_token") return undefined;

  const nowSeconds = Math.floor(Date.now() / 1000);
  const stillFresh =
    options.props.googleAccessTokenExpiresAt - nowSeconds >
    REFRESH_MARGIN_SECONDS;
  if (stillFresh) return { accessTokenProps: options.props };

  const refreshed = await refreshGoogleAccessToken({
    refreshToken: options.props.googleRefreshToken,
    clientId: options.env.GOOGLE_CLIENT_ID,
    clientSecret: options.env.GOOGLE_CLIENT_SECRET,
  });

  const updated: Props = {
    ...options.props,
    googleAccessToken: refreshed.access_token,
    googleAccessTokenExpiresAt: nowSeconds + refreshed.expires_in,
    googleRefreshToken:
      refreshed.refresh_token ?? options.props.googleRefreshToken,
  };

  return {
    accessTokenProps: updated,
    newProps: updated,
    accessTokenTTL: refreshed.expires_in,
  };
}
