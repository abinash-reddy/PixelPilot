import { ApiError, parseId, requireUser, route } from "@/lib/api";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ assetId: string }> };

/** Streams a private asset to its owner. RLS on design_assets and storage.objects decides who may read it. */
export const GET = route(async (_request: Request, { params }: Params) => {
  const { repo } = await requireUser();
  const asset = await repo.getAsset(parseId((await params).assetId, "asset"));
  if (!asset || asset.status !== "ready" || !asset.storagePath) throw new ApiError(404, "not_found", "Asset not found.");
  const file = await repo.downloadAssetFile(asset.storagePath);
  return new Response(file.bytes as BodyInit, {
    headers: {
      "Content-Type": asset.mimeType ?? file.mimeType,
      "Cache-Control": "private, max-age=31536000, immutable",
      "Content-Disposition": "inline",
    },
  });
});
