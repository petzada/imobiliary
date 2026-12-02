import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../ok-page';

export const Route = createFileRoute('/(site)/')({
  component: () => <OkPage id="site" />,
});
