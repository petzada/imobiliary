import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/equipe/')({
  component: () => <OkPage id="painel/equipe" />,
});
