import { pathToFileURL } from 'node:url'
import { generateVAPIDKeys } from 'web-push'

export function formatVapidEnv(k: { publicKey: string; privateKey: string }): string {
  return `VAPID_PUBLIC_KEY=${k.publicKey}\nVAPID_PRIVATE_KEY=${k.privateKey}`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(formatVapidEnv(generateVAPIDKeys()))
  console.log('VAPID_SUBJECT=mailto:<email quản trị>')
}
