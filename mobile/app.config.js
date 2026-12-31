/**
 * Layers the build-time bits on top of app.json.
 *
 * Android blocks plain HTTP in release builds. The LAN/emulator demo needs it;
 * production over HTTPS must not have it. Rather than toggling that by hand
 * before every build, derive it from the API URL the build was given.
 */
module.exports = ({ config }) => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? '';
  const needsCleartext = apiUrl.startsWith('http://');

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ['expo-build-properties', { android: { usesCleartextTraffic: needsCleartext } }],
    ],
    extra: {
      ...(config.extra ?? {}),
      apiUrl,
      cleartextAllowed: needsCleartext,
    },
  };
};
