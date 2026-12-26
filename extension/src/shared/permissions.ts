/** Asking Chrome for access, only for what is being added, and only from a click. */

export type OptionalPermission = 'tabs' | 'tabGroups' | 'favicon' | 'notifications'

export const ANY_SITE = 'https://*/*'

export const hasOrigins = (origins: string[]) => chrome.permissions.contains({ origins })

export const hasPermission = (permission: OptionalPermission) => chrome.permissions.contains({ permissions: [permission] })

/** Must be called first thing in a click handler: Chrome turns the request down once the click is over. */
export async function askOrigins(origins: string[]): Promise<boolean> {
  try {
    return await chrome.permissions.request({ origins: [...new Set(origins)] })
  } catch {
    return false
  }
}

export async function askPermission(permission: OptionalPermission): Promise<boolean> {
  try {
    return await chrome.permissions.request({ permissions: [permission] })
  } catch {
    return false
  }
}

/** Which of these Synora may not read yet. */
export async function missingOrigins(origins: string[]): Promise<string[]> {
  const unique = [...new Set(origins)]
  const held = await Promise.all(unique.map((origin) => hasOrigins([origin])))
  return unique.filter((_, index) => !held[index])
}

/** Gives back access that no source needs any more. */
export async function releaseOrigins(origins: string[], stillNeeded: string[]): Promise<void> {
  const unused = origins.filter((origin) => !stillNeeded.includes(origin))
  if (!unused.length || (await hasOrigins([ANY_SITE]))) return
  await chrome.permissions.remove({ origins: unused }).catch(() => false)
}
