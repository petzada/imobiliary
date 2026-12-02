import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/imoveis/')({
  component: () => <OkPage id="painel/imoveis" />,
});
