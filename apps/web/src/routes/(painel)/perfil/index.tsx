import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/perfil/')({
  component: () => <OkPage id="painel/perfil" />,
});
