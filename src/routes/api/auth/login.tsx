import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/auth/login')({
  server: { handlers: {
    POST: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    }
  } },
});
