export const API_PREFIX = 'api/v';
export const API_VERSION = '1';

export const REFRESH_COOKIE = 'refreshToken';
/** The browser sends the refresh token only to the sign-in routes. */
export const REFRESH_COOKIE_PATH = `/${API_PREFIX}${API_VERSION}/auth`;
