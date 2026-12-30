// True inside the Android app. There, Capacitor sends fetch() through the phone's own HTTP stack,
// so browser-only limits (CORS, https-only pages) don't apply.
export const isNative = () => !!(typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.());
