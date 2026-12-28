/**
 * The page that search engines are told about.
 */
export interface DescribedPage {
  /**
   * Public address of the site, with a slash at its end.
   */
  site: string
  url: string
  title: string
  description: string
  /**
   * Whether this is the home page rather than a page of the documentation.
   */
  home: boolean
}

/**
 * Describe a page in the vocabulary of schema.org: the home page is the application, the others are
 * articles about it.
 */
export function structuredData({ site, url, title, description, home }: DescribedPage): string {
  const organization = { '@type': 'Organization', name: 'North Foundry', url: 'https://northfoundry.eu' }
  const data = home
    ? {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'Sandpost',
        url,
        description,
        image: `${site}social-preview.png`,
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'macOS, Windows, Linux',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
        publisher: organization,
      }
    : {
        '@context': 'https://schema.org',
        '@type': 'TechArticle',
        headline: title,
        description,
        url,
        inLanguage: 'en',
        image: `${site}social-preview.png`,
        isPartOf: { '@type': 'WebSite', name: 'Sandpost', url: site },
        publisher: organization,
      }
  // A closing script tag inside the text would end the element.
  return JSON.stringify(data).replaceAll('<', '\\u003c')
}
