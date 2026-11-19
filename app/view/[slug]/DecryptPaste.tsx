'use client'

import { useSecret } from '@/hooks'

export default function DecryptPaste({
  children,
}: {
  initialContent: string
  language: string
  children: React.ReactNode
}) {
  const clickHandler = useSecret(
    () => {
      alert(
        'Due to the license problem, the decryption function has been removed from Drops. Please use the official web client (https://abra.js.org) to decrypt your content. See also https://github.com/BioniCosmos/drops/issues/2.',
      )
    },
    () => {},
  )
  return <div onClick={clickHandler}>{children}</div>
}
