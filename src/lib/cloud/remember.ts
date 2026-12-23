/** «مرا به خاطر بسپار»: اگر خاموش باشد، نشست پس از بستن کامل برنامه پایان می‌یابد. */
const OFF = "kimia-no-remember";
const BEAT = "kimia-alive";
const TAB = "kimia-tab";
const STALE_MS = 2 * 60 * 1000;

export function setRemember(remember: boolean) {
  try {
    if (remember) localStorage.removeItem(OFF);
    else localStorage.setItem(OFF, "1");
    sessionStorage.setItem(TAB, "1");
    localStorage.setItem(BEAT, String(Date.now()));
  } catch { /* حافظه‌ی مرورگر در دسترس نیست */ }
}

/** ضربان برنامه‌ی باز، تا پنجره‌ی دوم نشست پنجره‌ی اول را نبندد. */
export function keepAlive() {
  const beat = () => { try { sessionStorage.setItem(TAB, "1"); localStorage.setItem(BEAT, String(Date.now())); } catch { /* */ } };
  const t = window.setInterval(beat, 15_000);
  return () => window.clearInterval(t);
}

export async function forgetSessionIfNeeded(endSession: () => Promise<unknown>, now = Date.now()) {
  try {
    if (!localStorage.getItem(OFF) || sessionStorage.getItem(TAB)) return false;
    if (now - Number(localStorage.getItem(BEAT) || 0) < STALE_MS) return false;
  } catch {
    return false;
  }
  await endSession().catch(() => {});
  return true;
}
