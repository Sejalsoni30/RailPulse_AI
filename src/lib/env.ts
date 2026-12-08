export function getClientEnvStatus() {
  return {
    firebaseConfigured: Boolean(
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
        process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
    ),
    mapsConfigured: Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY),
    mapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "",
  };
}

export function getServerEnvStatus() {
  return {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    vertexConfigured: Boolean(
      process.env.VERTEX_AI_ENDPOINT && process.env.VERTEX_AI_ACCESS_TOKEN
    ),
    firebaseAdminConfigured: Boolean(
      process.env.FIREBASE_ADMIN_PROJECT_ID &&
        process.env.FIREBASE_ADMIN_CLIENT_EMAIL &&
        process.env.FIREBASE_ADMIN_PRIVATE_KEY
    ),
  };
}
