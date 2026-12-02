import { createFileRoute } from '@tanstack/react-router';
import { OkPage } from '../../../ok-page';

export const Route = createFileRoute('/(painel)/onboarding/')({
  component: () => <OkPage id="painel/onboarding" />,
});
