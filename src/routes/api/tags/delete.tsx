import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/tags/delete')({
  server: { handlers: {
    POST: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    }
  } },
});
