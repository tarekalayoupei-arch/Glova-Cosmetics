import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { products, settings } from "@/db/schema";

const seed = [
  // Page 5 — Serums & Ampoules
  { brand: "ANUA", name: "Azelaic Acid 10 Hyaluron Serum", size: "Serum · 30 ml", category: "Serums & Ampoules", description: "Soothing redness-relief serum with 10% azelaic acid and hyaluronic acid for calm, balanced skin.", price: 7800, image: "/images/products/p01.jpeg", rating: 4.9, featured: true, badge: "Bestseller", nameAr: "سيروم أزيليك أسيد 10 هيالورون", descriptionAr: "سيروم مهدئ للاحمرار بحمض الأزيليك والهيالورونيك لبشرة متوازنة." },
  { brand: "ANUA", name: "Peach 70 Niacin Serum", size: "Serum · 30 ml", category: "Serums & Ampoules", description: "Brightening glass-skin serum formulated with 70% peach extract and 5% niacinamide.", price: 7500, image: "/images/products/p02.jpeg", rating: 4.8, featured: true, badge: "Bestseller", nameAr: "سيروم بيتش 70 نياسين", descriptionAr: "سيروم مضيء لجلد زجاجي بخلاصة الخوخ 70% والنياسيناميد." },
  { brand: "MISSHA", name: "Vita C Plus Spot Correcting & Firming Ampoule", size: "Ampoule · 30 ml", category: "Serums & Ampoules", description: "Vitamin C and collagen ampoule that targets dark spots and boosts skin elasticity.", price: 8200, image: "/images/products/p03.jpeg", rating: 4.8, nameAr: "أمبول فيتا سي للتفتيح والشد", descriptionAr: "أمبول فيتامين سي وكولاجين يستهدف البقع الداكنة ومرونة البشرة." },
  { brand: "MEDICUBE", name: "TXA Niacinamide 15 Serum", size: "Serum · 30 ml", category: "Serums & Ampoules", description: "High-potency tranexamic acid and niacinamide serum for even tone and radiant clarity.", price: 8900, image: "/images/products/p04.jpeg", rating: 4.9, featured: true, badge: "New", nameAr: "سيروم تي إكس إيه نياسيناميد 15", descriptionAr: "سيروم مركّز بحمض الترانيكساميك والنياسيناميد لتوحيد اللون." },
  { brand: "MEDICUBE", name: "Deep Vita A Retinol Serum", size: "Serum · 30 ml", category: "Serums & Ampoules", description: "Concentrated retinol serum designed to refine texture and visibly smooth fine lines.", price: 9500, image: "/images/products/p05.jpeg", rating: 4.8, nameAr: "سيروم ديب فيتا إيه ريتينول", descriptionAr: "سيروم ريتينول مركّز لنعومة الملمس وتقليل الخطوط الدقيقة." },
  { brand: "MEDICUBE", name: "Retinol Boosting Serum 1.9%", size: "Serum · 30 ml", category: "Serums & Ampoules", description: "Intensive retinol boosting formula for firmer, smoother, and renewed skin.", price: 9900, image: "/images/products/p06.jpeg", rating: 4.8, nameAr: "سيروم ريتينول بوستينغ 1.9%", descriptionAr: "تركيبة ريتينول مكثفة لبشرة أكثر شداً ونعومة." },
  { brand: "MEDICUBE", name: "One Day Exosome Shot 7500", size: "Exosome shot · 30 ml", category: "Serums & Ampoules", description: "Advanced exosome pore-refining ampoule for glass-skin smoothness and elasticity.", price: 11200, image: "/images/products/p07.jpeg", rating: 4.9, featured: true, badge: "Back in stock", nameAr: "ون داي إكسوسوم شوت 7500", descriptionAr: "أمبول إكسوسوم متقدم لتضييق المسام ونعومة الجلد الزجاجي." },
  { brand: "MEDICUBE", name: "PDRN Pink Collagen Exosome Shot 2000", size: "Exosome shot · 30 ml", category: "Serums & Ampoules", description: "Pink PDRN and collagen exosome booster for plumping hydration and glow.", price: 10500, image: "/images/products/p08.jpeg", rating: 4.9, nameAr: "بي دي آر إن بينك كولاجين 2000", descriptionAr: "معزز بي دي آر إن وكولاجين لترطيب ممتلئ وإشراق." },

  // Page 6 — Ampoules, Creams & Masks
  { brand: "MEDICUBE", name: "AGE-R Vita C Pro Ampoule", size: "Ampoule · 20 ml", category: "Creams & Masks", description: "Pro-grade vitamin C antioxidant ampoule for luminous, firmer-looking skin.", price: 10800, image: "/images/products/p09.jpeg", rating: 4.9, nameAr: "أمبول إيج آر فيتا سي برو", descriptionAr: "أمبول فيتامين سي مضاد للأكسدة لإشراق وبشرة أكثر شداً." },
  { brand: "TOCOBO", name: "Bifida Biome Essence", size: "Essence · 50 ml", category: "Creams & Masks", description: "Barrier-strengthening fermented bifida essence for deep hydration and resilience.", price: 7900, image: "/images/products/p10.jpeg", rating: 4.8, nameAr: "إيسنس بيفيدا بايوم", descriptionAr: "إيسنس مخمّر لتقوية الحاجز الواقي وترطيب عميق." },
  { brand: "MEDICUBE", name: "Deep Vita C Capsule Cream", size: "Cream · 55 g", category: "Creams & Masks", description: "Dual-texture vitamin C capsule gel cream for brightening and dewy moisture.", price: 9200, image: "/images/products/p11.jpeg", rating: 4.9, nameAr: "كريم ديب فيتا سي كابسول", descriptionAr: "كريم هلامي بفيتامين سي للتفتيح وندى الترطيب." },
  { brand: "MEDICUBE", name: "TXA Niacinamide Capsule Cream", size: "Cream · 55 g", category: "Creams & Masks", description: "Tranexamic acid & niacinamide capsule cream for luminous, even-toned skin.", price: 9400, image: "/images/products/p12.jpeg", rating: 4.9, nameAr: "كريم تي إكس إيه نياسيناميد كابسول", descriptionAr: "كريم بحمض الترانيكساميك والنياسيناميد للون موحّد ومشرق." },
  { brand: "DR.REJU-ALL", name: "PD3 Advanced PDRN Rejuvenating Cream", size: "Cream · 20 ml", category: "Creams & Masks", description: "Targeted PDRN recovery cream to soothe, repair, and strengthen compromised skin.", price: 8500, image: "/images/products/p13.jpeg", rating: 4.8, nameAr: "كريم بي دي 3 المتجدد", descriptionAr: "كريم تعافي بالبي دي آر إن لتهدئة البشرة وترميمها." },
  { brand: "MEDICUBE", name: "Collagen Night Wrapping Mask", size: "Night mask · 75 ml", category: "Creams & Masks", description: "Overnight peel-off collagen film mask that locks in hydration for bouncy morning glow.", price: 8800, image: "/images/products/p14.jpeg", rating: 4.9, nameAr: "قناع الكولاجين الليلي", descriptionAr: "قناع ليلي فيلمي بالكولاجين يحبس الترطيب حتى الصباح." },
  { brand: "MEDICUBE", name: "Kojic Acid Turmeric Night Wrapping Mask", size: "Night mask · 75 ml", category: "Creams & Masks", description: "Brightening overnight wrapping mask with kojic acid and turmeric.", price: 8800, image: "/images/products/p15.jpeg", rating: 4.8, nameAr: "قناع كوجيك أسيد والكركم الليلي", descriptionAr: "قناع ليلي مفتّح بحمض الكوجيك والكركم." },

  // Page 7 — Pads, Cleansers & Lip Care
  { brand: "MEDICUBE", name: "Deep Vita C Pad", size: "Toner pads · 70 pads", category: "Pads & Cleansers", description: "Vitamin-rich toning pads that gently exfoliate and brighten dull skin.", price: 7900, image: "/images/products/p16.jpeg", rating: 4.8, nameAr: "باد ديب فيتا سي", descriptionAr: "أقراص تونر غنية بالفيتامينات لتقشير لطيف وتفتيح." },
  { brand: "ANUA", name: "Heartleaf 77 Pore Care Pad", size: "Toner pads · 70 pads", category: "Pads & Cleansers", description: "Calming heartleaf toner pads that minimize pores and soothe irritation.", price: 7600, image: "/images/products/p17.jpeg", rating: 4.9, nameAr: "باد هيرتليف 77 للعناية بالمسام", descriptionAr: "أقراص تونر مهدئة بالهيرتليف لتقليل المسام والتهيّج." },
  { brand: "HEIMISH", name: "All Clean Green Foam pH 5.5", size: "Cleansing foam", category: "Pads & Cleansers", description: "Mild pH-balanced gel-to-foam cleanser with centella asiatica and witch hazel.", price: 4500, image: "/images/products/p18.jpeg", rating: 4.8, nameAr: "رغوة التنظيف الخضراء pH 5.5", descriptionAr: "غسول رغوي لطيف متوازن الحموضة بالسينتيلا." },
  { brand: "TOCOBO", name: "Calamine Pore Control Cleansing Oil", size: "Cleansing oil · 200 ml", category: "Pads & Cleansers", description: "Lightweight calamine cleansing oil that melts away makeup and excess sebum.", price: 6800, image: "/images/products/p19.jpeg", rating: 4.8, nameAr: "زيت تنظيف كالامين للمسام", descriptionAr: "زيت تنظيف خفيف بالكالامين يذيب المكياج والزيوت الزائدة." },
  { brand: "TOCOBO", name: "Coconut Clay Cleansing Foam", size: "Cleansing foam", category: "Pads & Cleansers", description: "Creamy micro-bubble clay cleanser that purifies pores without stripping moisture.", price: 4800, image: "/images/products/p20.jpeg", rating: 4.7, nameAr: "رغوة التنظيف بالطين وجوز الهند", descriptionAr: "رغوة كريمية بالطين تنقّي المسام دون تجفيف." },
  { brand: "CELIMAX", name: "Dual Barrier Mild Gel Cleanser", size: "Gel cleanser · 200 ml", category: "Pads & Cleansers", description: "Ceramide-infused mild gel cleanser crafted for sensitive and dry skin barriers.", price: 6400, image: "/images/products/p21.jpeg", rating: 4.8, nameAr: "غسول الجل اللطيف للحاجز المزدوج", descriptionAr: "غسول جل لطيف بالسيراميد للبشرة الحساسة والجافة." },
  { brand: "TOCOBO", name: "Glass Tinted Lip Balm", size: "Lip balm · 3.5 g", category: "Lip Care", description: "High-shine moisturizing tinted lip balm with glossy sheer color.", price: 4900, image: "/images/products/p22.jpeg", rating: 4.8, nameAr: "بلسم شفاه زجاجي ملوّن", descriptionAr: "بلسم شفاه مرطب بلمعة زجاجية ولون شفاف." },
  { brand: "TOCOBO", name: "Powder Cream Lip Balm", size: "Lip balm · 3.5 g", category: "Lip Care", description: "Velvety soft-matte lip balm infused with nourishing botanical oils.", price: 4900, image: "/images/products/p23.jpeg", rating: 4.7, nameAr: "بلسم شفاه كريمي مطفي", descriptionAr: "بلسم شفاه ناعم مطفي بزيوت نباتية مغذية." },

  // Page 8 — Toner, Sun & Hair Care
  { brand: "MEDICUBE", name: "Zero Pore Toner", size: "Toner · 250 ml", category: "Toner & Sun Care", description: "AHA + BHA pore-tightening toner for clear, refined, shine-free skin.", price: 7200, image: "/images/products/p24.jpeg", rating: 4.8, nameAr: "تونر زيرو بور", descriptionAr: "تونر بأحماض AHA وBHA لتضييق المسام وتنقية البشرة." },
  { brand: "TOCOBO", name: "Cica Cooling Sun Stick SPF50+ PA++++", size: "Sun stick · 19 g", category: "Toner & Sun Care", description: "Cooling matte cica sun stick for effortless mess-free UV protection on the go.", price: 6200, image: "/images/products/p25.jpeg", rating: 4.9, featured: true, badge: "Bestseller", nameAr: "ستيك واقٍ من الشمس سيكا SPF50+", descriptionAr: "ستيك شمسي بارد مطفي بحماية عالية في أي وقت." },
  { brand: "TOCOBO", name: "Cica Calming Sun Serum SPF50+ PA++++", size: "Sun serum · 50 ml", category: "Toner & Sun Care", description: "Featherlight soothing cica sun serum with zero white cast.", price: 6400, image: "/images/products/p26.jpeg", rating: 4.9, nameAr: "سيروم واقٍ من الشمس سيكا SPF50+", descriptionAr: "سيروم شمسي خفيف مهدئ بالسينتيلا دون أثر أبيض." },
  { brand: "TOCOBO", name: "Vita Tone Up Sun Cream SPF50+ PA++++", size: "Sun cream · 50 ml", category: "Toner & Sun Care", description: "Vitamin-enriched rose tone-up sunscreen for radiant daily protection.", price: 6400, image: "/images/products/p27.jpeg", rating: 4.8, nameAr: "كريم واقٍ من الشمس فيتا تون أب SPF50+", descriptionAr: "كريم شمسي بفيتامينات لمسة وردية وحماية يومية." },
  { brand: "ELIZAVECCA", name: "CER-100 Collagen Ceramide Coating Protein Treatment", size: "Hair treatment", category: "Hair Care", description: "Bestselling collagen & ceramide protein treatment for silky, repaired hair.", price: 4200, image: "/images/products/p28.jpeg", rating: 4.9, nameAr: "معالج الشعر بالكولاجين CER-100", descriptionAr: "معالج بروتيني بالسيراميد لشعر حريري مُرمّم." },
  { brand: "AROMATICA", name: "Rosemary Scalp Scaling Shampoo", size: "Shampoo · 400 ml", category: "Hair Care", description: "Silicone-free aromatic rosemary shampoo that gently exfoliates and revitalizes the scalp.", price: 7400, image: "/images/products/p29.jpeg", rating: 4.9, nameAr: "شامبو إكليل الجبل لفروة الرأس", descriptionAr: "شامبو عطري خالٍ من السيليكون يقشّر الفروة بلطف." },
];

// Reserve a separate settings row so the profile catalog is imported once.
// Deleting or editing products in the dashboard won't restore the seed later.
const catalogMarker = 2;

async function ensureCatalog() {
  const [initialized] = await db.select({ id: settings.id }).from(settings).where(eq(settings.id, catalogMarker));
  if (!initialized) {
    await db.transaction(async (tx) => {
      const [claimed] = await tx.insert(settings).values({ id: catalogMarker, data: '{"catalogInitialized":true}' }).onConflictDoNothing().returning({ id: settings.id });
      if (!claimed) return;
      const [existing] = await tx.select({ id: products.id }).from(products).limit(1);
      if (!existing) await tx.insert(products).values(seed.map((product, index) => ({ ...product, sortOrder: index })));
    });
  }
}

export async function getProducts() {
  await ensureCatalog();
  return db.select().from(products).where(eq(products.visible, true)).orderBy(products.sortOrder, products.id);
}

export async function getAllProducts() {
  await ensureCatalog();
  return db.select().from(products).orderBy(products.sortOrder, products.id);
}

export async function getProductById(id: number) {
  await ensureCatalog();
  const [product] = await db.select().from(products).where(and(eq(products.id, id), eq(products.visible, true))).limit(1);
  return product;
}

export async function getRelatedProducts(product: Product, limit = 4) {
  await ensureCatalog();
  const related = await db.select().from(products).where(and(eq(products.visible, true), ne(products.id, product.id))).orderBy(desc(products.featured), desc(products.rating), products.id).limit(12);
  return related.filter((item) => item.brand === product.brand || item.category === product.category).slice(0, limit);
}

export type Product = Awaited<ReturnType<typeof getProducts>>[number];
