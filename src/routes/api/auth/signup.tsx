import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/auth/signup')({
  server: { handlers: {
    POST: async ({ request }) => {
      const { storyboardApi } = await import('@/lib/storyboard-api.server');
      return storyboardApi(request);
    }
  } },
});
