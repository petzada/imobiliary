import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/leads/')({
  component: () => <OkPage id="painel/leads" />,
});
