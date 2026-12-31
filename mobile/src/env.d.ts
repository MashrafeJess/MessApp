/**
 * Expo replaces `process.env.EXPO_PUBLIC_*` at build time. React Native has no
 * Node runtime, so declare just the shape the app actually reads rather than
 * pulling @types/node into a mobile project.
 */
declare const process: {
  env: {
    EXPO_PUBLIC_API_URL?: string;
    [key: string]: string | undefined;
  };
};
