import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/plano/')({
  component: () => <OkPage id="painel/plano" />,
});
