import { jwtVerify, SignJWT } from 'jose';
import { cookies } from 'next/headers';
import { HttpError, secretEquals } from '../http';

export const alertCookie = 'swap_spot_alert_owner';
const issuer = 'swap-spot';
const maxAge = 12 * 60 * 60;
function ownerKey() {
  const secret = process.env.ALERT_OWNER_TOKEN;
  if (!secret || secret.length < 32) throw new HttpError(503, 'Browser alerts are not configured');
  return secret;
}

export async function startAlertSession(token: string) {
  const secret = ownerKey();
  if (!secretEquals(token, secret)) throw new HttpError(401, 'Invalid owner token');
  const value = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(issuer)
    .setSubject('alert-owner')
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(new TextEncoder().encode(secret));
  return { value, maxAge };
}

export async function requireAlertOwner() {
  const value = (await cookies()).get(alertCookie)?.value;
  if (!value) throw new HttpError(401, 'Owner session required');
  const key = new TextEncoder().encode(ownerKey());
  try {
    await jwtVerify(value, key, { issuer, subject: 'alert-owner', algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Owner session required');
  }
}
