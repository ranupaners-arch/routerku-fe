// Passkey WebAuthn: daftar dari Pengaturan, masuk dari halaman login.
import { api, post } from './api'

const b64urlToBuf = (s: string) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4)
  const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad)
  return Uint8Array.from(raw, (c) => c.charCodeAt(0)).buffer
}
const bufToB64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export const passkeySupported = () =>
  typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials

interface RegisterOptions {
  challenge: string
  rp: { id: string; name: string }
  user: { id: string; name: string; displayName: string }
  pubKeyCredParams: { type: 'public-key'; alg: number }[]
  timeout: number
  attestation: AttestationConveyancePreference
  excludeCredentials: { type: 'public-key'; id: string; transports?: AuthenticatorTransport[] }[]
  authenticatorSelection: AuthenticatorSelectionCriteria
}

export async function registerPasskey(name: string) {
  const opts = await post<RegisterOptions>('/auth/passkey/register/options', {})
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: b64urlToBuf(opts.challenge),
      rp: opts.rp,
      user: { id: b64urlToBuf(opts.user.id), name: opts.user.name, displayName: opts.user.displayName },
      pubKeyCredParams: opts.pubKeyCredParams,
      timeout: opts.timeout,
      attestation: opts.attestation,
      excludeCredentials: opts.excludeCredentials.map((c) => ({
        type: 'public-key' as const,
        id: b64urlToBuf(c.id),
        transports: c.transports,
      })),
      authenticatorSelection: opts.authenticatorSelection,
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('Pendaftaran passkey dibatalkan.')
  const res = cred.response as AuthenticatorAttestationResponse
  return post('/auth/passkey/register/verify', {
    id: cred.id,
    name,
    response: {
      clientDataJSON: bufToB64url(res.clientDataJSON),
      attestationObject: bufToB64url(res.attestationObject),
      transports: typeof res.getTransports === 'function' ? res.getTransports() : [],
    },
  })
}

interface LoginOptions {
  challenge: string
  rpId: string
  timeout: number
  userVerification: UserVerificationRequirement
}

export async function loginWithPasskey(): Promise<{ token?: string; mfa_required?: boolean; mfa_setup_required?: boolean; mfa_token?: string }> {
  const opts = await post<LoginOptions>('/auth/passkey/login/options', {})
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: b64urlToBuf(opts.challenge),
      rpId: opts.rpId,
      timeout: opts.timeout,
      userVerification: opts.userVerification,
      allowCredentials: [],
    },
  })) as PublicKeyCredential | null
  if (!cred) throw new Error('Masuk dengan passkey dibatalkan.')
  const res = cred.response as AuthenticatorAssertionResponse
  return post('/auth/passkey/login/verify', {
    id: cred.id,
    response: {
      clientDataJSON: bufToB64url(res.clientDataJSON),
      authenticatorData: bufToB64url(res.authenticatorData),
      signature: bufToB64url(res.signature),
      userHandle: res.userHandle ? bufToB64url(res.userHandle) : null,
    },
  })
}

export interface PasskeyItem {
  id: string
  name: string
  created_at: string
  last_used_at: string | null
  backed_up: boolean
}

export const listPasskeys = () => api<{ items: PasskeyItem[]; enabled: boolean }>('/me/passkeys')
