import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/pages-store')({
  server: { handlers: {
    GET: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    },
    POST: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    }
  } },
});
