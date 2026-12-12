import { describe, expect, it } from "vitest";
import {
  ORGANIZATION_ID,
  WEBSITE_ID,
  aboutGraph,
  breadcrumbsGraph,
  fundraiserGraph,
  homeGraph,
  organizationGraph,
  serializeJsonLd,
  type JsonLd,
} from "./structured-data";
import { SITE_URL } from "@gouplift/shared/site";

// What search engines are told about each kind of page. The builders are the
// only place that decides it, so these tests are the check that nothing
// private, invented or unsafe gets into a page's data.

const nodes = (data: JsonLd) => data["@graph"] as JsonLd[];
const nodeOf = (data: JsonLd, type: string) =>
  nodes(data).find((node) => node["@type"] === type);

describe("serializeJsonLd", () => {
  it("can't be ended early by what a visitor wrote", () => {
    const text = serializeJsonLd({
      name: 'Hope </script><script>alert("x")</script> <!-- ',
    });
    expect(text).not.toContain("<");
    expect(text).toContain("\\u003c/script>");
  });

  it("still reads back as exactly what was written", () => {
    const data = {
      name: "A </script> title, “quotes” and \u2028 a line separator",
      list: [1, "two", null],
    };
    expect(JSON.parse(serializeJsonLd(data))).toEqual(data);
  });

  it("writes the line separators as escapes", () => {
    const text = serializeJsonLd({ name: "a\u2028b\u2029c" });
    expect(text).not.toContain("\u2028");
    expect(text).not.toContain("\u2029");
  });
});

describe("the homepage", () => {
  const home = homeGraph();

  it("describes GoUplift and the site, and nothing more", () => {
    expect(home["@context"]).toBe("https://schema.org");
    expect(nodes(home).map((node) => node["@type"])).toEqual([
      "Organization",
      "WebSite",
    ]);
    expect(nodeOf(home, "Organization")).toMatchObject({
      "@id": ORGANIZATION_ID,
      name: "GoUplift",
      url: SITE_URL,
      logo: { url: `${SITE_URL}/apple-icon.png` },
    });
    expect(nodeOf(home, "WebSite")).toMatchObject({
      "@id": WEBSITE_ID,
      name: "GoUplift",
      url: SITE_URL,
      publisher: { "@id": ORGANIZATION_ID },
    });
  });

  it("names no one, because the page names no one", () => {
    const text = JSON.stringify(home);
    expect(text).not.toContain("Darius");
    expect(text).not.toContain("Tommy");
    expect(text).not.toContain("founder");
  });

  it("doesn't invent contact details or accounts", () => {
    const organization = nodeOf(home, "Organization")!;
    expect(organization).not.toHaveProperty("contactPoint");
    expect(organization).not.toHaveProperty("email");
    expect(organization).not.toHaveProperty("telephone");
    // SOCIAL_LINKS is empty until there are real accounts.
    expect(organization).not.toHaveProperty("sameAs");
  });

  it("doesn't offer a search box that GoUplift doesn't have", () => {
    expect(JSON.stringify(home)).not.toContain("SearchAction");
  });
});

describe("the About page", () => {
  const about = aboutGraph({
    path: "/about",
    name: "About GoUplift",
    description: "What GoUplift is.",
  });

  it("credits the idea to Darius Densel and the website to Tommy Maro", () => {
    expect(nodeOf(about, "Organization")).toMatchObject({
      founder: { "@type": "Person", name: "Darius Densel" },
    });
    expect(nodeOf(about, "WebSite")).toMatchObject({
      creator: { "@type": "Person", name: "Tommy Maro" },
    });
  });

  it("is an About page for GoUplift, with its place in the site", () => {
    expect(nodeOf(about, "AboutPage")).toMatchObject({
      url: `${SITE_URL}/about`,
      about: { "@id": ORGANIZATION_ID },
      isPartOf: { "@id": WEBSITE_ID },
      breadcrumb: {
        itemListElement: [
          { position: 1, name: "GoUplift", item: SITE_URL },
          { position: 2, name: "About GoUplift", item: `${SITE_URL}/about` },
        ],
      },
    });
  });
});

describe("breadcrumbsGraph", () => {
  it("starts at the homepage and numbers each step from 1, with full addresses", () => {
    const [list] = nodes(
      breadcrumbsGraph({ name: "Pricing & fees", path: "/pricing" }),
    );
    expect(list).toEqual({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "GoUplift", item: SITE_URL },
        {
          "@type": "ListItem",
          position: 2,
          name: "Pricing & fees",
          item: `${SITE_URL}/pricing`,
        },
      ],
    });
  });
});

describe("a fundraiser's page", () => {
  const fundraiser = {
    id: "jh7a1",
    title: "Water for Kajiado: a borehole for 400 families",
    tagline: "Clean water within 500 metres of every home",
    story: "A long story about the borehole.",
    imageUrl: "https://happy-otter-1.convex.cloud/api/storage/abc",
    location: "Kajiado",
    createdAt: Date.parse("2026-11-02T08:00:00Z"),
    updatedAt: Date.parse("2026-12-01T10:30:00Z"),
    acceptingDonations: true,
    recipient: { slug: "wema-centre", name: "Wema Centre" },
  };
  const page = (
    overrides: Partial<Parameters<typeof fundraiserGraph>[0]> = {},
  ) => nodeOf(fundraiserGraph({ ...fundraiser, ...overrides }), "WebPage")!;

  it("says what the page says, at the page's own address", () => {
    expect(page()).toMatchObject({
      "@id": `${SITE_URL}/fundraiser/jh7a1#webpage`,
      url: `${SITE_URL}/fundraiser/jh7a1`,
      name: fundraiser.title,
      description: "Clean water within 500 metres of every home",
      datePublished: "2026-11-02T08:00:00.000Z",
      dateModified: "2026-12-01T10:30:00.000Z",
      image: fundraiser.imageUrl,
      primaryImageOfPage: { url: fundraiser.imageUrl },
      contentLocation: { "@type": "Place", name: "Kajiado" },
      isPartOf: { "@id": WEBSITE_ID },
    });
  });

  it("sits under Fundraisers in the breadcrumbs", () => {
    const crumbs = (page().breadcrumb as JsonLd).itemListElement as JsonLd[];
    expect(
      crumbs.map((crumb) => [crumb.position, crumb.name, crumb.item]),
    ).toEqual([
      [1, "GoUplift", SITE_URL],
      [2, "Fundraisers", `${SITE_URL}/fundraisers`],
      [3, fundraiser.title, `${SITE_URL}/fundraiser/jh7a1`],
    ]);
  });

  it("offers a donate action to the organization while it takes donations", () => {
    expect(page().potentialAction).toEqual({
      "@type": "DonateAction",
      name: "Donate",
      target: `${SITE_URL}/fundraiser/jh7a1`,
      recipient: {
        "@type": "Organization",
        name: "Wema Centre",
        mainEntityOfPage: `${SITE_URL}/organizations/wema-centre`,
      },
    });
  });

  it("offers none once it has ended or stopped, or names no recipient it doesn't have", () => {
    expect(page({ acceptingDonations: false })).not.toHaveProperty(
      "potentialAction",
    );
    expect(page({ recipient: null }).potentialAction).toEqual({
      "@type": "DonateAction",
      name: "Donate",
      target: `${SITE_URL}/fundraiser/jh7a1`,
    });
  });

  it("falls back to the story, cut to a sentence-sized description", () => {
    const story = "word ".repeat(200);
    const description = page({ tagline: null, story }).description as string;
    expect(description.length).toBeLessThanOrEqual(300);
    expect(description.endsWith("…")).toBe(true);
    expect(page({ tagline: "  ", story: "  " }).description).toBe(
      "Support this fundraiser on GoUplift.",
    );
  });

  it("leaves out a picture that isn't https, and a place it wasn't given", () => {
    const plain = page({
      imageUrl: "http://photos.example/cover.jpg",
      location: null,
    });
    expect(plain).not.toHaveProperty("image");
    expect(plain).not.toHaveProperty("primaryImageOfPage");
    expect(plain).not.toHaveProperty("contentLocation");
    expect(page({ imageUrl: "not a url" })).not.toHaveProperty("image");
    expect(page({ imageUrl: null })).not.toHaveProperty("image");
  });

  it("takes only the fields it names: no people, no amounts", () => {
    const record = {
      ...fundraiser,
      // What the fundraiser's record also holds. None of it is the page's data.
      creatorId: "users:creator",
      creatorName: "Wanjiru Kamau",
      beneficiaryName: "Grace Atieno",
      beneficiaryRelationship: "Daughter",
      amountRaised: 184500,
      goalAmount: 400000,
      donorCount: 61,
      payoutAccount: "0712 345 678",
    };
    const text = JSON.stringify(fundraiserGraph(record));
    for (const private_ of [
      "users:creator",
      "Wanjiru",
      "Grace Atieno",
      "Daughter",
      "184500",
      "400000",
      "0712",
    ]) {
      expect(text).not.toContain(private_);
    }
  });

  it("is safe to put in a page even when the title tries to close the tag", () => {
    const text = serializeJsonLd(
      fundraiserGraph({
        ...fundraiser,
        title: "</script><img src=x onerror=1>",
      }),
    );
    expect(text).not.toContain("<");
  });

  it("encodes an id that isn't a plain word in the address", () => {
    expect(page({ id: "a b/c" }).url).toBe(`${SITE_URL}/fundraiser/a%20b%2Fc`);
  });
});

describe("an organization's page", () => {
  const organization = {
    slug: "wema-centre",
    name: "Wema Centre",
    description: "A children's home in Nairobi.",
    logoUrl: "https://happy-otter-1.convex.cloud/api/storage/logo",
    imageUrl: "https://happy-otter-1.convex.cloud/api/storage/banner",
    isPublicBenefit: false,
    registrationNumber: "CPR/2019/448812",
  };
  const graphOf = (
    overrides: Partial<Parameters<typeof organizationGraph>[0]> = {},
  ) => organizationGraph({ ...organization, ...overrides });
  const entity = (overrides = {}) => {
    const g = graphOf(overrides);
    return nodes(g).find(
      (node) =>
        node["@id"] === `${SITE_URL}/organizations/wema-centre#organization`,
    )!;
  };

  it("describes the page, and the organization it is about", () => {
    const g = graphOf();
    expect(nodes(g)[0]).toMatchObject({
      "@type": "WebPage",
      url: `${SITE_URL}/organizations/wema-centre`,
      name: "Wema Centre",
      mainEntity: {
        "@id": `${SITE_URL}/organizations/wema-centre#organization`,
      },
    });
    expect(entity()).toMatchObject({
      "@type": "Organization",
      name: "Wema Centre",
      description: "A children's home in Nairobi.",
      logo: organization.logoUrl,
      image: organization.imageUrl,
      identifier: {
        "@type": "PropertyValue",
        propertyID: "Registration number",
        value: "CPR/2019/448812",
      },
    });
  });

  it("calls a public benefit organization an NGO", () => {
    expect(entity({ isPublicBenefit: true })["@type"]).toBe("NGO");
  });

  it("gives the registration number only when the page does", () => {
    expect(entity({ registrationNumber: null })).not.toHaveProperty(
      "identifier",
    );
    expect(entity({ registrationNumber: "" })).not.toHaveProperty("identifier");
  });

  it("sits under Organizations in the breadcrumbs", () => {
    const crumbs = (nodes(graphOf())[0].breadcrumb as JsonLd)
      .itemListElement as JsonLd[];
    expect(crumbs.map((crumb) => crumb.name)).toEqual([
      "GoUplift",
      "Organizations",
      "Wema Centre",
    ]);
  });

  it("never names the organization's own website as who it is", () => {
    // The website is typed in by the organization; a search engine would take
    // it as the entity's identity. The builder doesn't even accept one.
    const text = JSON.stringify(
      graphOf({ website: "https://famous-brand.example" } as never),
    );
    expect(text).not.toContain("famous-brand");
    expect(text).not.toContain("sameAs");
  });

  it("leaves out what it wasn't given and pictures that aren't https", () => {
    const bare = entity({
      description: null,
      logoUrl: "http://insecure.example/logo.png",
      imageUrl: null,
      registrationNumber: null,
    });
    expect(Object.keys(bare).sort()).toEqual(
      ["@id", "@type", "mainEntityOfPage", "name"].sort(),
    );
  });
});
