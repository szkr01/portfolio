import part_pigtail_R from "./pigtail_R.webp";
import part_pigtail_L from "./pigtail_L.webp";
import part_back_hair from "./back_hair.webp";
import part_body_inner from "./body_inner.webp";
import part_neck_shadow from "./neck_shadow.webp";
import part_ribbon from "./ribbon.webp";
import part_face_base from "./face_base.webp";
import part_nose from "./nose.webp";
import part_eye_R_sclera from "./eye_R_sclera.webp";
import part_eye_L_sclera from "./eye_L_sclera.webp";
import part_eye_R_iris from "./eye_R_iris.webp";
import part_eye_L_iris from "./eye_L_iris.webp";
import part_eye_R_highlight from "./eye_R_highlight.webp";
import part_eye_L_highlight from "./eye_L_highlight.webp";
import part_eye_R_lashes_upper from "./eye_R_lashes_upper.webp";
import part_eye_L_lashes_upper from "./eye_L_lashes_upper.webp";
import part_brow_R from "./brow_R.webp";
import part_brow_L from "./brow_L.webp";
import part_mouth_closed from "./mouth_closed.webp";
import part_hair_side_R from "./hair_side_R.webp";
import part_hair_side_L from "./hair_side_L.webp";
import part_hair_bangs from "./hair_bangs.webp";

export interface Live2DPartAsset {
  x: number;
  y: number;
  w: number;
  h: number;
  src: string;
}

export type Live2DPartId =
  | "pigtail_R"
  | "pigtail_L"
  | "back_hair"
  | "body_inner"
  | "neck_shadow"
  | "ribbon"
  | "face_base"
  | "nose"
  | "eye_R_sclera"
  | "eye_L_sclera"
  | "eye_R_iris"
  | "eye_L_iris"
  | "eye_R_highlight"
  | "eye_L_highlight"
  | "eye_R_lashes_upper"
  | "eye_L_lashes_upper"
  | "brow_R"
  | "brow_L"
  | "mouth_closed"
  | "hair_side_R"
  | "hair_side_L"
  | "hair_bangs";

export const LIVE2D_PARTS: Record<Live2DPartId, Live2DPartAsset> = {
  pigtail_R: { x: 131, y: 642, w: 298, h: 382, src: part_pigtail_R },
  pigtail_L: { x: 778, y: 642, w: 235, h: 382, src: part_pigtail_L },
  back_hair: { x: 48, y: 2, w: 938, h: 718, src: part_back_hair },
  body_inner: { x: 104, y: 627, w: 870, h: 397, src: part_body_inner },
  neck_shadow: { x: 452, y: 685, w: 185, h: 87, src: part_neck_shadow },
  ribbon: { x: 376, y: 815, w: 336, h: 209, src: part_ribbon },
  face_base: { x: 208, y: 49, w: 697, h: 666, src: part_face_base },
  nose: { x: 502, y: 559, w: 13, h: 13, src: part_nose },
  eye_R_sclera: { x: 238, y: 418, w: 164, h: 112, src: part_eye_R_sclera },
  eye_L_sclera: { x: 638, y: 440, w: 170, h: 119, src: part_eye_L_sclera },
  eye_R_iris: { x: 287, y: 412, w: 105, h: 119, src: part_eye_R_iris },
  eye_L_iris: { x: 653, y: 432, w: 109, h: 125, src: part_eye_L_iris },
  eye_R_highlight: { x: 285, y: 425, w: 108, h: 108, src: part_eye_R_highlight },
  eye_L_highlight: { x: 652, y: 441, w: 112, h: 118, src: part_eye_L_highlight },
  eye_R_lashes_upper: { x: 196, y: 391, w: 221, h: 104, src: part_eye_R_lashes_upper },
  eye_L_lashes_upper: { x: 624, y: 406, w: 226, h: 126, src: part_eye_L_lashes_upper },
  brow_R: { x: 236, y: 357, w: 168, h: 22, src: part_brow_R },
  brow_L: { x: 652, y: 371, w: 177, h: 52, src: part_brow_L },
  mouth_closed: { x: 512, y: 673, w: 27, h: 12, src: part_mouth_closed },
  hair_side_R: { x: 199, y: 230, w: 143, h: 645, src: part_hair_side_R },
  hair_side_L: { x: 667, y: 264, w: 194, h: 637, src: part_hair_side_L },
  hair_bangs: { x: 48, y: 2, w: 905, h: 614, src: part_hair_bangs }
};
