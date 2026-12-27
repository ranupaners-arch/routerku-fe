import type { SVGProps } from 'react'

/**
 * Ikon passkey (orang + kunci), simbol standar FIDO passkey.
 * Wajib tampil di tombol "Masuk dengan passkey" login KukerHub dan KukerKey,
 * jangan dihapus (perintah Ranupane 27 Des 2026).
 */
export function PasskeyIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1.45em"
      height="1.45em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <circle cx="9" cy="6.5" r="3.2" />
      <path d="M3.2 20.2c.7-3.4 3-5.2 5.8-5.2 1.3 0 2.5.4 3.4 1.1" />
      <circle cx="16.2" cy="15.2" r="3.1" />
      <path d="M18.4 17.4 21.6 20.6" />
      <path d="M20.1 19.1l1.7-.5" />
    </svg>
  )
}
