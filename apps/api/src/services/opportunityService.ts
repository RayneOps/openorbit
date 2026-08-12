import type { Prisma } from "@rayne/db";
import { prisma } from "../lib/prisma";
import {
  opportunityCardInclude,
  opportunityDetailInclude,
  toOpportunityCardDTO,
  toOpportunityDetailDTO,
} from "../lib/mappers";
import type { OpportunitySearchQuery } from "../validation/opportunityQuery";
import type { PaginatedResponse, OpportunityCardDTO } from "@rayne/types";

function buildWhere(query: OpportunitySearchQuery): Prisma.OpportunityWhereInput {
  const where: Prisma.OpportunityWhereInput = { AND: [] };
  const and = where.AND as Prisma.OpportunityWhereInput[];

  if (query.q) {
    and.push({
      OR: [
        { title: { contains: query.q } },
        { description: { contains: query.q } },
        { eligibilitySummary: { contains: query.q } },
        { organization: { name: { contains: query.q } } },
        { tags: { some: { tag: { name: { contains: query.q } } } } },
      ],
    });
  }

  if (query.organizationSlug) and.push({ organization: { slug: query.organizationSlug } });
  if (query.type?.length) and.push({ type: { in: query.type } });
  if (query.country?.length) and.push({ country: { in: query.country } });
  if (query.format?.length) and.push({ format: { in: query.format } });
  if (query.feeStatus?.length) and.push({ feeStatus: { in: query.feeStatus } });
  if (query.fundingStatus?.length) and.push({ fundingStatus: { in: query.fundingStatus } });

  if (query.travelCovered) {
    and.push({ coverageItems: { some: { key: "travel", status: "COVERED" } } });
  }
  if (query.accommodationCovered) {
    and.push({ coverageItems: { some: { key: "accommodation", status: "COVERED" } } });
  }

  if (query.closingSoon) {
    const in14Days = new Date();
    in14Days.setDate(in14Days.getDate() + 14);
    and.push({
      applicationDeadline: { gte: new Date(), lte: in14Days },
    });
  }

  return where;
}

function buildOrderBy(sort: OpportunitySearchQuery["sort"]): Prisma.OpportunityOrderByWithRelationInput {
  switch (sort) {
    case "deadline":
      return { applicationDeadline: "asc" };
    case "newest":
      return { createdAt: "desc" };
    case "score":
      return { opportunityScore: "desc" };
    default:
      return { createdAt: "desc" };
  }
}

export async function searchOpportunities(
  query: OpportunitySearchQuery,
): Promise<PaginatedResponse<OpportunityCardDTO>> {
  const where = buildWhere(query);
  const orderBy = buildOrderBy(query.sort);
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 12;

  const [rows, total] = await Promise.all([
    prisma.opportunity.findMany({
      where,
      include: opportunityCardInclude,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.opportunity.count({ where }),
  ]);

  return {
    items: rows.map(toOpportunityCardDTO),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getOpportunityBySlug(slug: string) {
  const opp = await prisma.opportunity.findUnique({
    where: { slug },
    include: opportunityDetailInclude,
  });
  if (!opp) return null;
  return toOpportunityDetailDTO(opp);
}

export async function listFeaturedSections() {
  const [featured, closingSoon, fullyFunded, recentlyAdded] = await Promise.all([
    prisma.opportunity.findMany({
      where: { verificationStatus: "VERIFIED" },
      include: opportunityCardInclude,
      orderBy: { opportunityScore: "desc" },
      take: 6,
    }),
    prisma.opportunity.findMany({
      where: {
        applicationDeadline: {
          gte: new Date(),
          lte: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        },
      },
      include: opportunityCardInclude,
      orderBy: { applicationDeadline: "asc" },
      take: 6,
    }),
    prisma.opportunity.findMany({
      where: { fundingStatus: "FULLY_FUNDED" },
      include: opportunityCardInclude,
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
    prisma.opportunity.findMany({
      include: opportunityCardInclude,
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  return {
    featured: featured.map(toOpportunityCardDTO),
    closingSoon: closingSoon.map(toOpportunityCardDTO),
    fullyFunded: fullyFunded.map(toOpportunityCardDTO),
    recentlyAdded: recentlyAdded.map(toOpportunityCardDTO),
  };
}
