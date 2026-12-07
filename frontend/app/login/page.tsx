import { LoginForm } from "@/components/LoginForm";
import { Card } from "@/components/ui/Card";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";

export default function LoginPage() {
  return (
    <Page className="grid gap-10 lg:grid-cols-2 lg:items-start lg:gap-16">
      <PageHeader
        eyebrow="Sign in · no password"
        title="Sign in"
        description="Enter your email and we'll send you a one-time sign-in link."
      />
      <Card className="w-full max-w-md lg:mt-8 lg:justify-self-end">
        <LoginForm />
      </Card>
    </Page>
  );
}
