import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../ok-page';

export const Route = createFileRoute('/(vitrine)/vitrine')({
  component: () => <OkPage id="vitrine" />,
});
