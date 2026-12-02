import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/visitas/')({
  component: () => <OkPage id="painel/visitas" />,
});
