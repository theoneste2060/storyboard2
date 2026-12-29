import { createFileRoute } from '@tanstack/react-router';
// SQLite-fallback media upload target (PUT the file bytes here). In
// Supabase mode nothing routes here because upload_url points at storage.
export const Route = createFileRoute('/api/media/blob/$id')({
  server: { handlers: {
    PUT: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    }
  } },
});
