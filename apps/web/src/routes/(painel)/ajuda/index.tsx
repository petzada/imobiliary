import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/ajuda/')({
  component: () => <OkPage id="painel/ajuda" />,
});
