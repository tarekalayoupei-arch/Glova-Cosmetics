import type { Product } from "@/lib/products";
import type { BiText } from "@/lib/i18n";

/**
 * Product detail content (How to Use, Skin Types, Key Ingredients) generated
 * from each product's existing name, description and category, so no new
 * database columns are required. It is general guidance only; the UI always
 * reminds shoppers to check the packaging.
 */

export type Ingredient = { name: BiText; benefit: BiText };

const lower = (product: Product) => `${product.name} ${product.description} ${product.size}`.toLowerCase();
const has = (...words: string[]) => (text: string) => words.some((word) => text.includes(word));

export function productRef(id: number): string {
  return `GLV-${String(id).padStart(4, "0")}`;
}

const CATEGORY_LABELS: Record<string, BiText> = {
  "Serums & Ampoules": { en: "Serums & Ampoules", ar: "الأمصال والأمبولات" },
  "Creams & Masks": { en: "Creams & Masks", ar: "الكريمات والأقنعة" },
  "Pads & Cleansers": { en: "Pads & Cleansers", ar: "وسادات التونر والمنظفات" },
  "Lip Care": { en: "Lip Care", ar: "العناية بالشفاه" },
  "Toner & Sun Care": { en: "Toner & Sun Care", ar: "التونر والحماية من الشمس" },
  "Hair Care": { en: "Hair Care", ar: "العناية بالشعر" },
};

/** Arabic label for a known category; unknown categories fall back to their own name. */
export function categoryLabel(category: string): BiText {
  return CATEGORY_LABELS[category] ?? { en: category, ar: category };
}

type Rule = { test: (text: string, product: Product) => boolean; value: BiText };

const HOW_TO: Rule[] = [
  {
    test: has("pad"),
    value: {
      en: "After cleansing, sweep one pad over the face, avoiding the eye area. Pat in the remaining essence, then follow with serum and moisturiser.",
      ar: "بعد تنظيف البشرة، امسح الوجه بوسادة واحدة مع تجنّب منطقة العينين، ثم ربّت على البشرة لامتصاص ما تبقى من الخلاصة، واتبعها بالسيروم والمرطب.",
    },
  },
  {
    test: has("cleansing oil"),
    value: {
      en: "Massage 2–3 pumps onto dry skin to dissolve makeup and sunscreen. Add a little water to emulsify, rinse well, and follow with a water-based cleanser.",
      ar: "دلّك 2–3 ضغطات على بشرة جافة لإذابة المكياج وواقي الشمس، ثم أضف قليلاً من الماء حتى يتحول إلى حليب، واشطف جيداً واتبعه بمنظف مائي.",
    },
  },
  {
    test: has("cleanser", "cleansing foam", "foam"),
    value: {
      en: "Lather a small amount with water and massage onto damp skin for 30–60 seconds. Rinse with lukewarm water. Use morning and evening.",
      ar: "اصنع رغوة من كمية صغيرة مع الماء، ودلّك بها البشرة الرطبة لمدة 30–60 ثانية، ثم اشطف بماء فاتر. يُستخدم صباحاً ومساءً.",
    },
  },
  {
    test: has("spf", "sunscreen"),
    value: {
      en: "Apply generously as the last step of your morning routine, 15 minutes before sun exposure. Reapply every 2 hours and after swimming or sweating.",
      ar: "ضعه بكمية وافرة كآخر خطوة في روتينك الصباحي قبل التعرض للشمس بـ15 دقيقة، وأعد وضعه كل ساعتين وبعد السباحة أو التعرق.",
    },
  },
  {
    test: has("shampoo"),
    value: {
      en: "Massage into wet hair, focusing on the scalp. Leave on for 1–2 minutes, then rinse thoroughly.",
      ar: "دلّكه على الشعر المبلل مع التركيز على فروة الرأس، واتركه لمدة 1–2 دقيقة ثم اشطفه جيداً.",
    },
  },
  {
    test: (_text, product) => product.category === "Hair Care",
    value: {
      en: "After shampooing, apply to towel-dried hair from mid-lengths to ends. Leave on for 3–5 minutes, then rinse.",
      ar: "بعد غسل الشعر بالشامبو، ضعه على الشعر المجفف بالمنشفة من منتصف الخصلات حتى الأطراف، واتركه 3–5 دقائق ثم اشطفه.",
    },
  },
  {
    test: (text, product) => product.category === "Lip Care" || text.includes("lip balm"),
    value: {
      en: "Apply directly to the lips whenever they feel dry. Wear alone or under lipstick.",
      ar: "ضعه مباشرة على الشفاه كلما شعرت بجفافها، ويمكن استخدامه وحده أو تحت أحمر الشفاه.",
    },
  },
  {
    test: has("mask"),
    value: {
      en: "As the last step of your evening routine, apply an even layer and leave on overnight. In the morning, peel off or rinse as directed on the pack. Use 2–3 times a week.",
      ar: "ضع طبقة متساوية كآخر خطوة في روتينك المسائي واتركه طوال الليل، ثم قشّره أو اشطفه صباحاً حسب التعليمات على العبوة. يُستخدم 2–3 مرات أسبوعياً.",
    },
  },
  {
    test: has("toner"),
    value: {
      en: "After cleansing, apply to a cotton pad or your palms and pat gently onto the face. Follow with serum and moisturiser.",
      ar: "بعد التنظيف، ضعه على قطنة أو على راحة يديك وربّت به بلطف على الوجه، ثم اتبعه بالسيروم والمرطب.",
    },
  },
  {
    test: has("cream"),
    value: {
      en: "Smooth a pea-sized amount over the face and neck as the final step of your routine, morning and/or evening.",
      ar: "وزّع كمية بحجم حبة البازلاء على الوجه والرقبة كآخر خطوة في روتينك، صباحاً و/أو مساءً.",
    },
  },
  {
    test: () => true,
    value: {
      en: "After cleansing and toning, apply 2–3 drops to the face and neck and pat gently until absorbed. Follow with moisturiser.",
      ar: "بعد التنظيف واستخدام التونر، ضع 2–3 قطرات على الوجه والرقبة وربّت بلطف حتى يمتص، ثم اتبعها بالمرطب.",
    },
  },
];

const RETINOL_NOTE: BiText = {
  en: " Use in the evening only: start 2–3 times a week and increase gradually, and always wear sunscreen the next day.",
  ar: " يُستخدم مساءً فقط: ابدأ مرتين إلى ثلاث مرات أسبوعياً وزد الاستخدام تدريجياً، واحرص دائماً على واقي الشمس في اليوم التالي.",
};

export function howToUse(product: Product): BiText {
  const text = lower(product);
  const base = HOW_TO.find((rule) => rule.test(text, product))!.value;
  if (!has("retinol", "vita a")(text)) return base;
  return { en: base.en + RETINOL_NOTE.en, ar: base.ar + RETINOL_NOTE.ar };
}

const SKIN_TYPES: Rule[] = [
  {
    test: has("retinol", "vita a"),
    value: {
      en: "Normal, combination and oily skin. If your skin is sensitive, start slowly and patch-test first. Ask your doctor before use during pregnancy.",
      ar: "البشرة العادية والمختلطة والدهنية. إذا كانت بشرتك حساسة فابدأ تدريجياً وجرّبه على جزء صغير أولاً، واستشر طبيبك قبل الاستخدام أثناء الحمل.",
    },
  },
  {
    test: (text, product) => product.category === "Hair Care" && text.includes("shampoo"),
    value: { en: "All hair types, especially oily or flaky scalps.", ar: "جميع أنواع الشعر، وخاصة فروة الرأس الدهنية أو المتقشرة." },
  },
  {
    test: (_text, product) => product.category === "Hair Care",
    value: { en: "Dry, damaged, frizzy or colour-treated hair.", ar: "الشعر الجاف أو التالف أو المجعد أو المصبوغ." },
  },
  {
    test: (_text, product) => product.category === "Lip Care",
    value: { en: "All lips, especially dry or chapped lips.", ar: "جميع أنواع الشفاه، وخاصة الشفاه الجافة أو المتشققة." },
  },
  {
    test: has("aha", "bha", "zero pore", "pore control", "clay"),
    value: { en: "Combination and oily skin, and skin with visible pores.", ar: "البشرة المختلطة والدهنية والبشرة ذات المسام الواضحة." },
  },
  {
    test: has("azelaic", "heartleaf", "cica", "calamine", "centella", "mild", "sensitive", "sooth", "calm", "barrier"),
    value: { en: "All skin types, especially sensitive, redness-prone or reactive skin.", ar: "جميع أنواع البشرة، وخاصة البشرة الحساسة أو المعرضة للاحمرار والتهيّج." },
  },
  {
    test: has("vita c", "vitamin c", "niacin", "txa", "kojic", "brighten", "tone-up", "tone up"),
    value: { en: "All skin types, especially dull skin, uneven tone and dark spots.", ar: "جميع أنواع البشرة، وخاصة البشرة الباهتة وغير الموحدة اللون وذات البقع الداكنة." },
  },
  {
    test: has("hyaluron", "hydrat", "moistur", "ceramide", "bifida", "collagen"),
    value: { en: "All skin types, especially dry and dehydrated skin.", ar: "جميع أنواع البشرة، وخاصة البشرة الجافة والمفتقرة إلى الترطيب." },
  },
  {
    test: () => true,
    value: { en: "Suitable for all skin types. Patch-test before first use.", ar: "مناسب لجميع أنواع البشرة. جرّبه على جزء صغير قبل الاستخدام الأول." },
  },
];

export function skinTypes(product: Product): BiText {
  const text = lower(product);
  return SKIN_TYPES.find((rule) => rule.test(text, product))!.value;
}

const INGREDIENTS: { words: string[]; item: Ingredient }[] = [
  { words: ["azelaic"], item: { name: { en: "Azelaic Acid", ar: "حمض الأزيليك" }, benefit: { en: "Calms redness and refines the look of pores.", ar: "يهدّئ الاحمرار ويحسّن مظهر المسام." } } },
  { words: ["hyaluron"], item: { name: { en: "Hyaluronic Acid", ar: "حمض الهيالورونيك" }, benefit: { en: "Draws in moisture for plump, hydrated skin.", ar: "يجذب الرطوبة لبشرة ممتلئة ومرطبة." } } },
  { words: ["peach"], item: { name: { en: "Peach Extract", ar: "خلاصة الخوخ" }, benefit: { en: "Gives a soft, luminous glass-skin finish.", ar: "يمنح البشرة إشراقة ناعمة ومظهراً زجاجياً." } } },
  { words: ["niacin"], item: { name: { en: "Niacinamide", ar: "النياسيناميد" }, benefit: { en: "Evens skin tone and supports the skin barrier.", ar: "يوحّد لون البشرة ويدعم حاجزها الطبيعي." } } },
  { words: ["vita c", "vitamin c"], item: { name: { en: "Vitamin C", ar: "فيتامين C" }, benefit: { en: "Brightens dullness and fades the look of dark spots.", ar: "يفتّح البهتان ويخفّف مظهر البقع الداكنة." } } },
  { words: ["txa", "tranexamic"], item: { name: { en: "Tranexamic Acid (TXA)", ar: "حمض الترانيكساميك (TXA)" }, benefit: { en: "Targets uneven tone and stubborn pigmentation.", ar: "يستهدف عدم توحّد اللون والتصبّغات العنيدة." } } },
  { words: ["retinol", "vita a"], item: { name: { en: "Retinol (Vitamin A)", ar: "الريتينول (فيتامين A)" }, benefit: { en: "Smooths texture and the look of fine lines.", ar: "ينعّم ملمس البشرة ومظهر الخطوط الدقيقة." } } },
  { words: ["exosome"], item: { name: { en: "Exosomes", ar: "الإكسوسومات" }, benefit: { en: "Support smoother, more elastic-looking skin.", ar: "تدعم بشرة أنعم وأكثر مرونة." } } },
  { words: ["pdrn"], item: { name: { en: "PDRN", ar: "PDRN" }, benefit: { en: "Helps soothe and visibly revitalise tired skin.", ar: "يساعد على تهدئة البشرة المتعبة وإنعاشها بشكل ملحوظ." } } },
  { words: ["collagen"], item: { name: { en: "Collagen", ar: "الكولاجين" }, benefit: { en: "Supports a firmer, bouncier, more resilient look.", ar: "يدعم مظهراً أكثر تماسكاً ومرونة." } } },
  { words: ["bifida"], item: { name: { en: "Bifida Ferment Lysate", ar: "خلاصة البيفيدا المخمّرة" }, benefit: { en: "Supports a resilient, balanced skin barrier.", ar: "يدعم حاجز بشرة متوازناً وأكثر مقاومة." } } },
  { words: ["kojic"], item: { name: { en: "Kojic Acid", ar: "حمض الكوجيك" }, benefit: { en: "Brightens and helps even out skin tone.", ar: "يفتّح البشرة ويساعد على توحيد لونها." } } },
  { words: ["turmeric"], item: { name: { en: "Turmeric", ar: "الكركم" }, benefit: { en: "Antioxidant care for a radiant complexion.", ar: "عناية مضادة للأكسدة لبشرة مشرقة." } } },
  { words: ["heartleaf"], item: { name: { en: "Heartleaf (Houttuynia Cordata)", ar: "عشبة هارت ليف" }, benefit: { en: "Soothes and calms irritated skin.", ar: "يهدّئ البشرة المتهيّجة ويلطّفها." } } },
  { words: ["centella", "cica"], item: { name: { en: "Centella Asiatica (Cica)", ar: "السنتيلا الآسيوية (سيكا)" }, benefit: { en: "Calms and comforts sensitive skin.", ar: "يهدّئ البشرة الحساسة ويريحها." } } },
  { words: ["witch hazel"], item: { name: { en: "Witch Hazel", ar: "بندق الساحرة" }, benefit: { en: "Gently purifies and tones the look of pores.", ar: "ينقّي البشرة بلطف ويحسّن مظهر المسام." } } },
  { words: ["calamine"], item: { name: { en: "Calamine", ar: "الكالامين" }, benefit: { en: "Soothes skin and helps control excess oil.", ar: "يهدّئ البشرة ويساعد على التحكم بالزيوت الزائدة." } } },
  { words: ["coconut"], item: { name: { en: "Coconut", ar: "جوز الهند" }, benefit: { en: "Nourishes skin while it cleanses.", ar: "يغذّي البشرة أثناء التنظيف." } } },
  { words: ["clay"], item: { name: { en: "Clay", ar: "الطين" }, benefit: { en: "Draws impurities out of pores.", ar: "يسحب الشوائب من المسام." } } },
  { words: ["ceramide"], item: { name: { en: "Ceramides", ar: "السيراميدات" }, benefit: { en: "Reinforce the protective moisture barrier.", ar: "تقوّي حاجز الرطوبة الواقي." } } },
  { words: ["aha"], item: { name: { en: "AHA", ar: "أحماض AHA" }, benefit: { en: "Gently exfoliates for smoother skin.", ar: "تقشّر البشرة بلطف لملمس أنعم." } } },
  { words: ["bha"], item: { name: { en: "BHA", ar: "حمض BHA" }, benefit: { en: "Clears pores and reduces excess shine.", ar: "ينظّف المسام ويقلّل اللمعان الزائد." } } },
  { words: ["rosemary"], item: { name: { en: "Rosemary", ar: "إكليل الجبل" }, benefit: { en: "Refreshes and revitalises the scalp.", ar: "ينعش فروة الرأس ويجدّد حيويتها." } } },
  { words: ["protein"], item: { name: { en: "Protein", ar: "البروتين" }, benefit: { en: "Helps repair and strengthen damaged hair.", ar: "يساعد على إصلاح الشعر التالف وتقويته." } } },
  { words: ["botanical oil"], item: { name: { en: "Botanical Oils", ar: "زيوت نباتية" }, benefit: { en: "Nourish and soften dry lips.", ar: "تغذّي الشفاه الجافة وتمنحها النعومة." } } },
  { words: ["spf"], item: { name: { en: "SPF50+ PA++++ UV Filters", ar: "فلاتر حماية SPF50+ PA++++" }, benefit: { en: "High broad-spectrum protection against UVA and UVB.", ar: "حماية عالية واسعة الطيف من أشعة UVA وUVB." } } },
];

/** Up to four highlighted ingredients found in the product's name or description. */
export function keyIngredients(product: Product): Ingredient[] {
  const text = lower(product);
  return INGREDIENTS.filter(({ words }) => words.some((word) => text.includes(word)))
    .map(({ item }) => item)
    .slice(0, 4);
}

export function availabilityText(product: Product): { key: "avail.out" | "avail.in" | "avail.request"; count?: number } {
  if (product.stock === 0) return { key: "avail.out" };
  if (product.stock !== null) return { key: "avail.in", count: product.stock };
  return { key: "avail.request" };
}
