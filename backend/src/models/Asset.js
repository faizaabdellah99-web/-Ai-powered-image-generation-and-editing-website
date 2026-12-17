import mongoose from 'mongoose';

export const ASSET_KINDS = ['upload', 'generated', 'bg-removed', 'upscaled', 'export'];

const assetSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ASSET_KINDS, required: true },
    storageKey: { type: String, required: true },
    mimeType: { type: String, required: true },
    width: Number,
    height: Number,
    size: Number,
    prompt: { type: String, maxlength: 2000 },
    sourceAsset: { type: mongoose.Schema.Types.ObjectId, ref: 'Asset' },
  },
  { timestamps: true }
);
assetSchema.index({ owner: 1, createdAt: -1 });

export default mongoose.model('Asset', assetSchema);
