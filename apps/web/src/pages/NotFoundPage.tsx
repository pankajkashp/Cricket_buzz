import { Link } from 'react-router';
import { EmptyState } from '../components/states';

export function NotFoundPage() {
  return (
    <main id="main">
      <EmptyState title="There is nothing at this address">
        <Link to="/" className="font-semibold text-text underline underline-offset-4">
          Go to the live match
        </Link>
      </EmptyState>
    </main>
  );
}
