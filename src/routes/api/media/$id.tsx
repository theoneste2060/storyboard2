import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/media/$id')({
  server: { handlers: {
    GET: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    },
    DELETE: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    }
  } },
});
