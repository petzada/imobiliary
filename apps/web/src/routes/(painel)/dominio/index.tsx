import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/dominio/')({
  component: () => <OkPage id="painel/dominio" />,
});
