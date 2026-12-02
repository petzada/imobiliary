import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/entrar/')({
  component: () => <OkPage id="painel/entrar" />,
});
