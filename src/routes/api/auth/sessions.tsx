import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/auth/sessions')({
  server: { handlers: {
    GET: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    }
  } },
});
