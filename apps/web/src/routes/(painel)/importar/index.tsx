import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/importar/')({
  component: () => <OkPage id="painel/importar" />,
});
