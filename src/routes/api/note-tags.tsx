import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/note-tags')({
  server: { handlers: {
    POST: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    }
  } },
});
