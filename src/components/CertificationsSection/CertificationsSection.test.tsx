import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import {
  CERTIFICATIONS_SOURCE_NOTES,
  CREDLY_BADGE_COUNT,
  IN_PROGRESS_CERTIFICATION,
} from '../../content/certifications';
import { CREDLY_BADGES_PATH } from '../../hooks/useCredlyBadges';
import { CertificationsSection } from './CertificationsSection';

const badge = (name: string, issued_at_date: string) => ({
  id: `id-${name}`,
  issued_at_date,
  badge_template: { name, image_url: `https://images.credly.com/${name}.png` },
});

const renderSection = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CertificationsSection />
    </QueryClientProvider>,
  );

type ObserverCallback = (entries: { isIntersecting: boolean }[]) => void;

/** Reports every observed element as visible at once, or only when `reveal` is called. */
const stubIntersectionObserver = (visibleAtOnce: boolean) => {
  let callback: ObserverCallback | undefined;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(onChange: ObserverCallback) {
        callback = onChange;
      }
      observe() {
        if (visibleAtOnce) callback?.([{ isIntersecting: true }]);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  return { reveal: () => act(() => callback?.([{ isIntersecting: true }])) };
};

describe('CertificationsSection', () => {
  beforeEach(() => {
    stubIntersectionObserver(true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows skeletons while the badges load', () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    renderSection();

    expect(document.querySelectorAll('article[aria-hidden="true"]')).toHaveLength(
      CREDLY_BADGE_COUNT,
    );
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('renders the Credly badges newest first, with the date from the response', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        data: [
          badge('AWS Certified Cloud Practitioner', '2021-10-24'),
          badge('AWS Certified AI Practitioner', '2026-09-30'),
        ],
      }),
    );
    renderSection();

    expect(await screen.findByText('AWS Certified AI Practitioner')).toBeInTheDocument();
    const names = screen
      .getAllByRole('article')
      .map((card) => within(card).getByRole('heading', { level: 3 }).textContent);
    expect(names).toEqual([
      'AWS Certified AI Practitioner',
      'AWS Certified Cloud Practitioner',
      'AWS Certified Developer – Associate',
    ]);
    expect(screen.getByText('September')).toBeInTheDocument();
    expect(screen.getByText('2021')).toBeInTheDocument();
  });

  it('links each earned badge to its Credly credential in a new tab', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ data: [badge('AWS Certified AI Practitioner', '2026-09-30')] }),
    );
    renderSection();

    const link = await screen.findByRole('link', {
      name: 'Show credential: AWS Certified AI Practitioner',
    });
    expect(link).toHaveAttribute(
      'href',
      'https://www.credly.com/badges/id-AWS Certified AI Practitioner/public_url',
    );
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getAllByRole('link', { name: /Show credential/ })).toHaveLength(1);
  });

  it('keeps the in-progress certification with its local badge', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ data: [] }));
    renderSection();

    expect(
      await screen.findByRole('article', {
        name: `In progress: ${IN_PROGRESS_CERTIFICATION.name}, expected ${IN_PROGRESS_CERTIFICATION.expected}`,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Currently learning for the DVA-C03/)).toHaveTextContent(
      `Expected in ${IN_PROGRESS_CERTIFICATION.expected}`,
    );
  });

  it('explains where the badges come from in the source card', () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    renderSection();

    CERTIFICATIONS_SOURCE_NOTES.forEach((note) => {
      expect(screen.getByText(note)).toBeInTheDocument();
    });
  });

  it('reports a failed request', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
    renderSection();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load');
  });

  it('waits to fetch the badges until the section nears the viewport', async () => {
    const fetchBadges = vi.fn(async () => Response.json({ data: [] }));
    vi.stubGlobal('fetch', fetchBadges);
    const { reveal } = stubIntersectionObserver(false);
    renderSection();

    expect(fetchBadges).not.toHaveBeenCalled();
    expect(document.querySelectorAll('article[aria-hidden="true"]')).toHaveLength(
      CREDLY_BADGE_COUNT,
    );

    reveal();
    await waitFor(() => expect(fetchBadges).toHaveBeenCalledTimes(1));
    expect(fetchBadges).toHaveBeenCalledWith(CREDLY_BADGES_PATH);
  });

  it('shimmers the placeholders only once the section nears the viewport', async () => {
    vi.stubGlobal('fetch', () => new Promise(() => {}));
    const { reveal } = stubIntersectionObserver(false);
    renderSection();

    const placeholders = () => document.querySelectorAll('article[aria-hidden="true"]');
    expect(placeholders()).toHaveLength(CREDLY_BADGE_COUNT);
    placeholders().forEach((placeholder) => expect(placeholder).not.toHaveClass('shimmer'));

    reveal();
    await waitFor(() =>
      placeholders().forEach((placeholder) => expect(placeholder).toHaveClass('shimmer')),
    );
  });
});
