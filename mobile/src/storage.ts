import * as Keychain from 'react-native-keychain';

/**
 * Small key/value wrapper over the device keystore, used for the session JWT.
 *
 * react-native-keychain stores credential *pairs* rather than loose values, so
 * each key gets its own `service` entry and the value is kept in the password
 * field. That is what keeps the token in Android's hardware-backed keystore
 * instead of plain SharedPreferences, where any rooted device could read it.
 */

export async function setItem(key: string, value: string): Promise<void> {
  try {
    await Keychain.setGenericPassword(key, value, { service: key });
  } catch {
    // Storage is a convenience here: never let it break sign-in.
  }
}

export async function getItem(key: string): Promise<string | null> {
  try {
    const entry = await Keychain.getGenericPassword({ service: key });
    return entry ? entry.password : null;
  } catch {
    return null;
  }
}

export async function removeItem(key: string): Promise<void> {
  try {
    await Keychain.resetGenericPassword({ service: key });
  } catch {
    // ignore
  }
}
