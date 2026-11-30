const GSI_SRC = "https://accounts.google.com/gsi/client"

interface GoogleId {
  initialize(config: {
    client_id: string
    hd?: string
    callback: (response: { credential: string }) => void
  }): void
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void
  disableAutoSelect(): void
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
  }
}

let loading: Promise<GoogleId> | null = null

/** Google Identity Services, its script loaded once per page. */
function loadGoogle(): Promise<GoogleId> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id)
  loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement("script")
    script.src = GSI_SRC
    script.async = true
    script.onload = () => {
      if (window.google?.accounts?.id) resolve(window.google.accounts.id)
      else reject(new Error("Google sign-in did not load"))
    }
    script.onerror = () => {
      loading = null
      script.remove()
      reject(new Error("Google sign-in could not load"))
    }
    document.head.append(script)
  })
  return loading
}

/** Draw Google's sign-in button in `parent`, limited to the `hd` domain. */
export async function renderSignInButton(
  parent: HTMLElement,
  clientId: string,
  hd: string,
  onCredential: (credential: string) => void,
  locale?: string,
): Promise<void> {
  const id = await loadGoogle()
  id.initialize({ client_id: clientId, hd, callback: (r) => onCredential(r.credential) })
  id.renderButton(parent, {
    type: "standard",
    theme: "outline",
    size: "large",
    text: "signin_with",
    locale,
  })
}

/** Stop Google signing this Colleague straight back in after a sign-out. */
export function forgetGoogleSession(): void {
  window.google?.accounts?.id?.disableAutoSelect()
}
