import type { Lang } from "@/lib/i18n";

/**
 * Bilingual product content.
 *
 * In Arabic the text is chosen in this order:
 *   1. the Arabic fields saved in the admin,
 *   2. the exact Arabic written for the delivered catalogue,
 *   3. automatic translation from a K-Beauty dictionary, which also covers products added later.
 * In English the saved text is always used as is.
 */

export type TranslatableProduct = {
  name: string;
  description: string;
  size: string;
  badge: string;
  nameAr?: string | null;
  descriptionAr?: string | null;
};

const norm = (value: string) => value.toLowerCase().replace(/[’'`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Exact Arabic for the delivered catalogue: English name, Arabic name, Arabic description. */
export const CATALOG: [string, string, string][] = [
  ["Azelaic Acid 10 Hyaluron Serum", "سيروم حمض الأزيليك 10 مع حمض الهيالورونيك", "سيروم مهدّئ يخفف الاحمرار بحمض الأزيليك 10% وحمض الهيالورونيك لبشرة هادئة ومتوازنة."],
  ["Peach 70 Niacin Serum", "سيروم الخوخ 70 مع النياسيناميد", "سيروم تفتيح يمنح البشرة مظهراً زجاجياً، بتركيبة من 70% مستخلص الخوخ و5% نياسيناميد."],
  ["Vita C Plus Spot Correcting & Firming Ampoule", "أمبول فيتامين C بلس لتصحيح البقع وشد البشرة", "أمبول بفيتامين C والكولاجين يستهدف البقع الداكنة ويعزز مرونة البشرة."],
  ["TXA Niacinamide 15 Serum", "سيروم الترانيكساميك والنياسيناميد 15", "سيروم مركّز بحمض الترانيكساميك والنياسيناميد لتوحيد لون البشرة وإشراقة صافية."],
  ["Deep Vita A Retinol Serum", "سيروم فيتامين A العميق بالريتينول", "سيروم ريتينول مركّز صُمم لتنعيم ملمس البشرة وتخفيف الخطوط الدقيقة بوضوح."],
  ["Retinol Boosting Serum 1.9%", "سيروم معزّز بالريتينول 1.9%", "تركيبة مكثفة معزّزة بالريتينول لبشرة أكثر تماسكاً ونعومة وتجدداً."],
  ["One Day Exosome Shot 7500", "جرعة الإكسوسوم اليومية 7500", "أمبول متطور بالإكسوسوم يضيّق المسام ويمنح البشرة نعومة كالزجاج ومرونة."],
  ["PDRN Pink Collagen Exosome Shot 2000", "جرعة PDRN الوردية بالكولاجين والإكسوسوم 2000", "معزّز وردي بـ PDRN والكولاجين والإكسوسوم لترطيب ممتلئ وإشراقة."],
  ["AGE-R Vita C Pro Ampoule", "أمبول AGE-R فيتامين C برو", "أمبول احترافي بفيتامين C المضاد للأكسدة لبشرة مضيئة وأكثر تماسكاً."],
  ["Bifida Biome Essence", "إيسنس البيفيدا بايوم", "إيسنس بيفيدا المخمّر يقوّي حاجز البشرة لترطيب عميق ومقاومة أكبر."],
  ["Deep Vita C Capsule Cream", "كريم فيتامين C العميق بالكبسولات", "كريم جل بفيتامين C بملمس مزدوج الكبسولات للتفتيح وترطيب مضيء."],
  ["TXA Niacinamide Capsule Cream", "كريم الكبسولات بالترانيكساميك والنياسيناميد", "كريم كبسولات بحمض الترانيكساميك والنياسيناميد لبشرة مضيئة ومتوحدة اللون."],
  ["PD3 Advanced PDRN Rejuvenating Cream", "كريم PD3 المتقدم بـ PDRN لتجديد البشرة", "كريم تجديد بـ PDRN يهدّئ البشرة المتعبة ويرمّمها ويقوّيها."],
  ["Collagen Night Wrapping Mask", "قناع الليل المغلّف بالكولاجين", "قناع ليلي يُقشّر بكولاجين يحبس الترطيب طوال الليل لبشرة مرنة ومضيئة صباحاً."],
  ["Kojic Acid Turmeric Night Wrapping Mask", "قناع الليل المغلّف بحمض الكوجيك والكركم", "قناع ليلي مغلّف للتفتيح بحمض الكوجيك والكركم."],
  ["Deep Vita C Pad", "وسادات فيتامين C العميقة", "وسادات تونر غنية بفيتامين C تقشّر البشرة بلطف وتمنحها إشراقة."],
  ["Heartleaf 77 Pore Care Pad", "وسادات عشبة القلب 77 للعناية بالمسام", "وسادات تونر مهدئة بعشبة القلب تضيّق المسام وتهدّئ التهيّج."],
  ["All Clean Green Foam pH 5.5", "غسول أخضر منظّف كلياً بدرجة حموضة 5.5", "منظّف لطيف متوازن الحموضة يتحول من جل إلى رغوة بسنتيلا آسياتيكا وبندق الساحرة."],
  ["Calamine Pore Control Cleansing Oil", "زيت منظّف بالكالامين لضبط المسام", "زيت منظّف خفيف بالكالامين يذيب المكياج والزيوت الزائدة."],
  ["Coconut Clay Cleansing Foam", "رغوة التنظيف بجوز الهند والطين", "منظّف طيني كريمي برغوة ناعمة ينقّي المسام دون أن يجفف البشرة."],
  ["Dual Barrier Mild Gel Cleanser", "منظّف جل لطيف للحاجز المزدوج", "منظّف جل لطيف غني بالسيراميد مصمم للبشرة الحساسة والجافة."],
  ["Glass Tinted Lip Balm", "بلسم شفاه ملون بلمعة زجاجية", "بلسم شفاه ملون ومرطب بلمعان عالٍ ولون شفاف جذاب."],
  ["Powder Cream Lip Balm", "بلسم شفاه كريمي بملمس مخملي", "بلسم شفاه بلمعان ناعم مطفي غني بزيوت نباتية مغذية."],
  ["Zero Pore Toner", "تونر زيرو بور لضيق المسام", "تونر بـ AHA وBHA يضيّق المسام لبشرة صافية ونقية بلا لمعان."],
  ["Cica Cooling Sun Stick SPF50+ PA++++", "ستيك واقي الشمس المهدّئ والمنعش SPF50+ PA++++", "ستيك واقي شمس بملمس مطفي ومنعش بسنتيلا، حماية سهلة من الشمس في أي مكان."],
  ["Cica Calming Sun Serum SPF50+ PA++++", "سيروم واقي الشمس المهدّئ بسنتيلا SPF50+ PA++++", "سيروم واقي شمس خفيف جداً ومهدّئ بسنتيلا دون أي أثر أبيض."],
  ["Vita Tone Up Sun Cream SPF50+ PA++++", "كريم واقي الشمس الموحّد للون بالفيتامينات SPF50+ PA++++", "واقي شمس غني بالفيتامينات يمنح البشرة تفتيحاً طبيعياً لحماية يومية مضيئة."],
  ["CER-100 Collagen Ceramide Coating Protein Treatment", "علاج بروتين CER-100 بالكولاجين والسيراميد للشعر", "علاج بروتيني بالكولاجين والسيراميد الأكثر مبيعاً لشعر حريري ومُرمّم."],
  ["Rosemary Scalp Scaling Shampoo", "شامبو تقشير فروة الرأس بإكليل الجبل", "شامبو عطري بإكليل الجبل خالٍ من السيليكون يقشّر فروة الرأس بلطف وينعشها."],
];

const CATALOG_AR = new Map(CATALOG.map(([en, name, description]) => [norm(en), { name, description }] as [string, { name: string; description: string }]));

export const BADGE_AR: Record<string, string> = {
  bestseller: "الأكثر مبيعاً",
  "best seller": "الأكثر مبيعاً",
  new: "جديد",
  "top rated": "الأعلى تقييماً",
  "back in stock": "عاد إلى المخزون",
  sale: "تخفيضات",
  exclusive: "حصري",
  "limited edition": "إصدار محدود",
  "staff pick": "اختيار الفريق",
};

/* ---------------------------------------------------------------- dictionary */
// phrase = Arabic   |  start with ~ for text that must not take a feminine ending   |  end with |f for a feminine product type

const FN = `
with=-
and=-
or=-
of=-
the=-
for=-
enriched=-
infused=-
containing=-
`;

const USE = `
all skin types=~لكل أنواع البشرة
any skin type=~لكل أنواع البشرة
oily skin=~للبشرة الدهنية
dry skin=~للبشرة الجافة
sensitive skin=~للبشرة الحساسة
combination skin=~للبشرة المختلطة
normal skin=~للبشرة العادية
acne-prone skin=~لبشرة المعرضة لحب الشباب
acne prone skin=~لبشرة المعرضة لحب الشباب
blemish-prone skin=~لبشرة المعرضة للحبوب
mature skin=~للبشرة الناضجة
dull skin=~للبشرة الباهتة
dehydrated skin=~لبشرة المفتقرة للترطيب
uneven skin tone=~للون غير الموحّد
dark spots=~للبقع الداكنة
fine lines=~للخطوط الدقيقة
face=~للوجه
facial=~للوجه
hair=~للشعر
scalp=~لفروة الرأس
lips=~للشفاه
lip=~للشفاه
eyes=~للعينين
eye=~للعينين
body=~للجسم
hands=~لليدين
hand=~لليدين
men=~للرجال
women=~للنساء
baby=~للأطفال
`;

const MISC = `
skin=البشرة
care=عناية
water=ماء
extract=مستخلص
cleansing=تنظيف
makeup=المكياج
remover=مزيل
sun=الشمس
day=يوم
spot=البقع
spots=البقع
pore=المسام
pores=المسام
blackheads=الرؤوس السوداء
wrinkles=التجاعيد
glow=إشراقة
control=ضبط
relief=~راحة للبشرة
repair=إصلاح
nutrition=تغذية
energy=طاقة
solution=حل
instant=فوري
fresh=~منعش
pure=نقي
milk=حليب
all=شامل
real=~حقيقي
healing=التهدئة
`;

const ADJ = `
one day=يومي
plus=~بلس
powder=~بودرة
dual barrier=~مزدوج للحاجز
spot correcting=~مصحّح للبقع
pore care=~للعناية بالمسام
pore control=~لضبط المسام
zero pore=~يضيّق المسام
anti-aging=~مكافحة الشيخوخة
anti-wrinkle=~مضاد للتجاعيد
fast-absorbing=~سريع الامتصاص
oil-free=~خالٍ من الزيوت
fragrance-free=~خالٍ من العطور
alcohol-free=~خالٍ من الكحول
silicone-free=~خالٍ من السيليكون
ph-balanced=~متوازن الحموضة
ph balanced=~متوازن الحموضة
high-shine=لامع
calming=مهدّئ
soothing=مهدّئ
hydrating=مرطّب
moisturizing=مرطّب
moisturising=مرطّب
brightening=مفتّح
whitening=مفتّح
firming=مشدّد
lifting=مشدّد
repairing=مرمّم
renewing=مجدّد
regenerating=مجدّد
rejuvenating=مجدّد
wrinkle=~للتجاعيد
cooling=منعش
refreshing=منعش
matte=~مطفي اللمعان
gentle=لطيف
mild=لطيف
deep=عميق
intensive=مكثّف
intense=مكثّف
advanced=متقدم
pro=~برو
daily=يومي
night=ليلي
nourishing=مغذٍ
lightweight=خفيف
featherlight=خفيف
non-sticky=~غير لاصق
tinted=ملون
glossy=لامع
velvety=مخملي
soft=ناعم
creamy=كريمي
clear=صافٍ
clean=نظيف
green=أخضر
pink=وردي
white=أبيض
black=أسود
gold=ذهبي
premium=فاخر
boosting=معزّز
strengthening=مقوٍ
protecting=واقٍ
exfoliating=مقشر
purifying=منقٍ
silky=حريري
coating=~يغلّف الشعر
scaling=مقشر
glass=~كالزجاج
tone-up=~يفتّح لون البشرة
tone up=~يفتّح لون البشرة
wrapping=مغلّف
foaming=رغوي
organic=عضوي
natural=طبيعي
herbal=عشبي
royal=ملكي
original=أصلي
rich=غني
water-based=~مائي
power=قوي
complex=مركّب
biome=بايوم
`;

const ING = `
heartleaf extract=مستخلص عشبة القلب
heartleaf=عشبة القلب
houttuynia=عشبة القلب
snail mucin=ميوسين الحلزون
snail secretion=إفرازات الحلزون
snail=ميوسين الحلزون
mucin=ميوسين الحلزون
centella asiatica=سنتيلا آسياتيكا
centella=السنتيلا
cica=السنتيلا
madecassoside=ماديكاسوسيد
niacinamide=النياسيناميد
niacin=النياسيناميد
hyaluronic acid=حمض الهيالورونيك
hyaluronic=حمض الهيالورونيك
hyaluron=حمض الهيالورونيك
sodium hyaluronate=هيالورونات الصوديوم
retinol=الريتينول
retinal=الريتينال
vita a=فيتامين A
vitamin a=فيتامين A
collagen extract=مستخلص الكولاجين
marine collagen=الكولاجين البحري
collagen=الكولاجين
rice bran oil=زيت نخالة الأرز
rice extract=مستخلص الأرز
rice water=ماء الأرز
rice bran=نخالة الأرز
rice=الأرز
ginseng extract=مستخلص الجينسنغ
ginseng water=ماء الجينسنغ
red ginseng=الجينسنغ الأحمر
ginseng=الجينسنغ
copper peptide=ببتيد النحاس
peptides=الببتيدات
peptide=الببتيدات
ceramide complex=مركّب السيراميد
ceramides=السيراميد
ceramide=السيراميد
provitamin b5=البانثينول
panthenol=البانثينول
vitamin c=فيتامين C
vita c=فيتامين C
ascorbic acid=حمض الأسكوربيك
vitamin e=فيتامين E
tocopherol=التوكوفيرول
vitamin d=فيتامين D
vitamin b=فيتامين B
vitamin=فيتامين
vita=الفيتامينات
azelaic acid=حمض الأزيليك
tranexamic acid=حمض الترانيكساميك
txa=حمض الترانيكساميك
kojic acid=حمض الكوجيك
arbutin=الأربوتين
glutathione=الجلوتاثيون
salicylic acid=حمض الساليسيليك
bha=~BHA
glycolic acid=حمض الجليكوليك
aha=~AHA
lactic acid=حمض اللاكتيك
pha=~PHA
glycerin=الجلسرين
glycerine=الجلسرين
squalane=سكوالان
shea butter=زبدة الشيا
coconut extract=مستخلص جوز الهند
coconut oil=زيت جوز الهند
coconut=جوز الهند
argan oil=زيت الأرجان
argan=الأرجان
jojoba oil=زيت الجوجوبا
jojoba=الجوجوبا
olive oil=زيت الزيتون
tea tree oil=زيت شجرة الشاي
tea tree=شجرة الشاي
witch hazel=بندق الساحرة
calendula=الكالندولا
chamomile=البابونج
damask rose=الورد الدمشقي
rose water=ماء الورد
rosehip=ثمر الورد
rose=الورد
turmeric=الكركم
green tea=الشاي الأخضر
propolis=البروبوليس
royal jelly=غذاء ملكات النحل
honey=العسل
bee venom=سم النحل
galactomyces=الجلاكتوميسيس
bifida ferment lysate=مستخلص البيفيدا المخمّرة
bifida ferment=مستخلص البيفيدا المخمّرة
bifida=مستخلص البيفيدا المخمّرة
lactobacillus=اللاكتوباسيلوس
probiotics=البروبيوتيك
probiotic=البروبيوتيك
fermented=المخمّرات
ferment=المخمّرات
pdrn=~PDRN
exosomes=الإكسوسوم
exosome=الإكسوسوم
adenosine=الأدينوسين
caffeine=الكافيين
zinc=الزنك
sulfur=الكبريت
kaolin=الكاولين
clay=الطين
charcoal=الفحم
calamine=الكالامين
peach extract=مستخلص الخوخ
peach=الخوخ
lemon=الليمون
orange=البرتقال
grapefruit=الجريب فروت
grape=العنب
apple=التفاح
aloe vera=الألوفيرا
aloe=الألوفيرا
cucumber=الخيار
oatmeal=الشوفان
oat=الشوفان
soybean=الصويا
soy=الصويا
walnut=الجوز
artemisia=الشيح
mugwort=الشيح
rosemary extract=مستخلص إكليل الجبل
rosemary oil=زيت إكليل الجبل
rosemary=إكليل الجبل
keratin=الكيراتين
protein=البروتين
biotin=البيوتين
allantoin=الألانتوين
beta-glucan=بيتا جلوكان
beta glucan=بيتا جلوكان
polyglutamic acid=حمض البولي جلوتاميك
`;

const TYPES = `
protein treatment=علاج بروتيني
exosome shot=جرعة إكسوسوم|f
cleansing foam=رغوة تنظيف|f
foaming cleanser=منظّف رغوي
cleansing oil=زيت منظّف
cleansing balm=بلسم منظّف
cleansing gel=جل منظّف
gel cleanser=منظّف جل
cleansing cream=كريم منظّف
cleansing milk=حليب منظّف
cleansing water=ماء منظّف
micellar water=ماء ميسيلار
makeup remover=مزيل مكياج
sun cream=كريم واقي شمس
sun stick=ستيك واقي شمس
sun serum=سيروم واقي شمس
sun milk=حليب واقي شمس
sun gel=جل واقي شمس
sun fluid=سائل واقي شمس
sun lotion=لوشن واقي شمس
sun cushion=كوشن واقي شمس|f
sunscreen=واقي شمس
gel cream=كريم جل
face cream=كريم للوجه
day cream=كريم نهاري
night cream=كريم ليلي
eye cream=كريم العينين
eye serum=سيروم العينين
eye patches=باتشات العينين
eye patch=باتش العينين
spot cream=كريم موضعي
acne patches=باتشات حب الشباب
acne patch=باتش حب الشباب
spot patch=باتش موضعي
face mask=قناع للوجه
sheet mask=قناع ورقي
tissue mask=قناع ورقي
sleeping mask=قناع ليلي
sleep mask=قناع ليلي
night mask=قناع ليلي
wash-off mask=قناع يُغسل
wash off mask=قناع يُغسل
peel-off mask=قناع يُقشّر
peel off mask=قناع يُقشّر
hydrogel mask=قناع هيدروجيل
clay mask=قناع طين
lip mask=قناع شفاه
lip balm=بلسم شفاه
lip oil=زيت شفاه
lip tint=تينت شفاه
lip gloss=ملمع شفاه
lipstick=أحمر شفاه
facial oil=زيت للوجه
face oil=زيت للوجه
face mist=رذاذ للوجه
hair treatment=علاج للشعر
hair mask=قناع للشعر
hair oil=زيت للشعر
hair serum=سيروم للشعر
hair tonic=تونيك للشعر
hair conditioner=بلسم شعر
scalp scrub=مقشر فروة الرأس
scalp tonic=تونيك فروة الرأس
dry shampoo=شامبو جاف
peeling gel=جل مقشر
peeling pads=وسادات مقشرة|f
peeling pad=وسادة مقشرة|f
toner pads=وسادات تونر|f
toner pad=وسادة تونر|f
hand cream=كريم لليدين
body lotion=لوشن للجسم
body cream=كريم للجسم
body wash=غسول الجسم
body oil=زيت للجسم
body scrub=مقشر للجسم
foot cream=كريم للقدمين
face wash=غسول الوجه
starter kit=طقم البداية
serum=سيروم
ampoule=أمبول
essence=إيسنس
toner=تونر
cleanser=منظّف
foam=رغوة|f
pads=وسادات|f
pad=وسادة|f
patches=باتشات
patch=باتش
wipes=مناديل|f
cream=كريم
moisturizer=مرطب
moisturiser=مرطب
mask=قناع
balm=بلسم
oil=زيت
gel=جل
mist=رذاذ
booster=معزّز
shot=جرعة|f
treatment=علاج
shampoo=شامبو
conditioner=بلسم شعر
scrub=مقشر
peeling=تقشير
exfoliator=مقشر
lotion=لوشن
emulsion=مستحلب
refiner=منعّم
softener=ملطّف
capsules=كبسولات|f
capsule=كبسولة|f
stick=ستيك
set=مجموعة|f
kit=طقم
duo=ثنائي
`;

type Category = "type" | "adj" | "ing" | "use" | "misc" | "fn";
type Word = { ar: string; cat: Category | "other" | "num"; fixed: boolean; feminine: boolean };

function readDictionary(raw: string, cat: Category): [string, Word][] {
  return raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.includes("=-"))
    .map((line) => {
      const [phrase, value = ""] = line.split("=");
      const text = value.trim();
      return [phrase.trim().toLowerCase(), { ar: text.replace(/\|f$/, "").replace(/^~/, ""), cat, fixed: text.startsWith("~"), feminine: cat === "type" && /\|f$/.test(text) }] as [string, Word];
    });
}

const DICT: Record<string, Word> = Object.fromEntries([
  ...readDictionary(FN, "fn"),
  ...readDictionary(USE, "use"),
  ...readDictionary(MISC, "misc"),
  ...readDictionary(ADJ, "adj"),
  ...readDictionary(ING, "ing"),
  ...readDictionary(TYPES, "type"),
]);

/* ---------------------------------------------------------------- engine */

const TOKEN = /[a-z0-9]+(?:['’.%+\-/][a-z0-9]+)*[+%]*/gi;

/** Splits text into dictionary words; words that are not known keep their original form. */
function tokenize(text: string): Word[] {
  const words = (text.match(TOKEN) ?? []).map((word) => word.replace(/^[-'.]+|[-'.]+$/g, "")).filter(Boolean);
  const out: Word[] = [];
  for (let i = 0; i < words.length; ) {
    let matched = false;
    for (let n = Math.min(4, words.length - i); n >= 1; n--) {
      const entry = DICT[words.slice(i, i + n).join(" ").toLowerCase()];
      if (entry) {
        out.push(entry);
        i += n;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    const word = words[i];
    const parts = word.includes("-") ? word.toLowerCase().split("-") : [];
    if (parts.length > 1 && parts.every((part) => DICT[part])) out.push(...parts.map((part) => DICT[part]));
    else out.push({ ar: word, cat: /^\d/.test(word) ? "num" : "other", fixed: true, feminine: false });
    i += 1;
  }
  return out.filter((word) => word.cat !== "fn");
}

const only = (list: string[]) => list.filter((value, index) => value && list.indexOf(value) === index);

const IRREGULAR: Record<string, string> = { "أخضر": "خضراء", "أبيض": "بيضاء", "أسود": "سوداء" };

/** Arabic adjectives agree with the noun: "تونر مهدّئ" but "رغوة مهدّئة". */
function agree(word: Word, feminine: boolean): string {
  const form = word.ar;
  if (!feminine || word.fixed || /[a-z]/i.test(form) || /\s/.test(form)) return form;
  if (IRREGULAR[form]) return IRREGULAR[form];
  if (/[ةىاءا]$/.test(form)) return form;
  return form.endsWith("ٍ") ? `${form.slice(0, -1)}ية` : `${form}ة`;
}

/** "بـ" (with) and "و" (and) join onto the following word: بالنياسيناميد، وحمض الهيالورونيك. */
function attach(prefix: string, word: string): string {
  if (/^[A-Z0-9]/.test(word)) return `${prefix === "ب" ? "بـ" : "و"}${word}`;
  return word.startsWith("ال") ? `${prefix}ال${word.slice(2)}` : `${prefix}${word}`;
}

function split(text: string): { head: Word | null; uses: string[]; others: string[]; adjs: Word[]; ings: string[] } {
  const tokens = tokenize(text);
  let headIndex = -1;
  for (let i = tokens.length - 1; i >= 0; i--) if (tokens[i].cat === "type") { headIndex = i; break; }
  const rest = tokens.filter((_, index) => index !== headIndex);
  return {
    head: headIndex >= 0 ? tokens[headIndex] : null,
    uses: only(rest.filter((word) => word.cat === "use").map((word) => word.ar)),
    others: only(rest.filter((word) => word.cat === "other" || word.cat === "num" || word.cat === "type" || word.cat === "misc").map((word) => word.ar)),
    adjs: rest.filter((word) => word.cat === "adj"),
    ings: only(rest.filter((word) => word.cat === "ing").map((word) => word.ar)),
  };
}

/** Automatic translation of a product name or short label. */
export function translateProductText(text: string): string {
  if (!text.trim()) return text;
  const { head, uses, others, adjs, ings } = split(text);
  const parts: string[] = [];
  if (head) {
    parts.push(head.ar, ...uses, ...others, ...only(adjs.map((word) => agree(word, head.feminine))));
    if (ings.length) parts.push(ings.map((value, index) => attach(index === 0 ? "ب" : "و", value)).join(" "));
  } else {
    parts.push(...others, ...adjs.map((word) => word.ar));
    if (ings.length) parts.push(ings.join(" و"));
  }
  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim() || text;
}

const UNITS: Record<string, string> = { ml: "مل", milliliter: "مل", milliliters: "مل", millilitre: "مل", millilitres: "مل", g: "جم", gr: "جم", gm: "جم", gram: "جم", grams: "جم", kg: "كجم", oz: "أونصة", pad: "وسادة", pads: "وسادة", patch: "باتش", patches: "باتش", sheet: "ورقة", sheets: "ورقة", pc: "قطعة", pcs: "قطعة", piece: "قطعة", pieces: "قطعة", stick: "قطعة", sticks: "قطعة", capsule: "كبسولة", capsules: "كبسولة", tablet: "قرص", tablets: "قرص" };

/** "Serum · 30 ml" becomes "سيروم · 30 مل". */
export function translateSize(size: string): string {
  if (!size.trim()) return size;
  const [label, ...amounts] = size.split(/\s*[·•|]\s*/).map((part) => part.trim()).filter(Boolean);
  const quantity = (value: string) => value.replace(/[a-z]+/gi, (unit) => UNITS[unit.toLowerCase()] ?? unit).replace(/\s+/g, " ").trim();
  if (amounts.length) return `${translateProductText(label)} · ${quantity(amounts.join(" "))}`;
  return /\d/.test(size) ? quantity(size) : translateProductText(size);
}

const BENEFITS: [RegExp, string][] = [
  [/spf|sunscreen|sun ?cream|sun ?stick|sun ?seris|sun ?serum|uv (protection|filter|ray)/, "يحمي البشرة من أشعة الشمس"],
  [/\bhair\b|scalp|shampoo|keratin/, "يعزز صحة الشعر وفروة الرأس"],
  [/\blips?\b|chapped/, "يرطّب الشفاه ويحميها من الجفاف"],
  [/cleans|foam|makeup|impurit|dirt|wash/, "ينظّف البشرة بعمق بلطف"],
  [/exfoliat|peel|\baha\b|\bbha\b|\bpha\b/, "يقشّر البشرة بلطف"],
  [/pore|blackhead/, "يضيّق المسام وينقّيها"],
  [/sooth|calm|redness|irritat|sensitiv/, "يهدّئ البشرة ويخفف الاحمرار"],
  [/hydrat|moistur|dewy|plump|quench|\bdry\b|water/, "يرطّب البشرة بعمق"],
  [/brighten|glow|radiant|luminous|dull|tone.?up|even.?tone|dark spot|pigment|\bspots?\b|whiten/, "يفتّح البشرة ويوحّد لونها"],
  [/firm|elastic|lift|tighten|sagging|bounc/, "يشدّ البشرة ويعزز مرونتها"],
  [/smooth|fine lines|wrinkle|retinol|retinal|vita a|anti.?aging|age-r|rejuven|renew|regenerat/, "ينعّم ملمس البشرة ويخفف الخطوط الدقيقة"],
  [/barrier|ceramide|protect|strengthen|resilien|bifida/, "يقوّي حاجز البشرة"],
  [/antioxidant|vitamin c|vita c|free radical/, "يحمي البشرة من الجذور الحرة"],
];

const SKIN_TYPES: [RegExp, string][] = [
  [/\bsensitiv/, "الحساسة"],
  [/\boily\b|sebum/, "الدهنية"],
  [/\bcombination\b/, "المختلطة"],
  [/\bacne\b|blemish|breakout|pimple/, "المعرضة لحب الشباب"],
  [/\bdehydrated\b/, "المفتقرة للترطيب"],
  [/\bdull\b/, "الباهتة"],
  [/\bdry\b/, "الجافة"],
  [/\bmature\b|aging|wrinkle/, "الناضجة"],
];

/**
 * Short Arabic description for a product without one. It is built from what the English text
 * says (product type, benefits, ingredients, skin types), so it is a faithful summary.
 */
/** Keeps the most specific wording when ingredients overlap: "الجينسنغ الأحمر" replaces "الجينسنغ". */
function prune(list: string[]): string[] {
  const keep = new Set<string>();
  for (const item of list) {
    const rival = [...keep].find((other) => other.includes(item) || item.includes(other));
    if (!rival) keep.add(item);
    else if (item.length > rival.length) {
      keep.delete(rival);
      keep.add(item);
    }
  }
  return list.filter((item) => keep.has(item));
}

export function describeInArabic(product: TranslatableProduct): string {
  const text = `${product.name}. ${product.description}`.toLowerCase();
  const { head, ings } = split(product.name);
  const feminine = !!head?.feminine;
  const benefits = BENEFITS.filter(([pattern]) => pattern.test(text)).map(([, arabic]) => arabic).slice(0, 3);
  const ingredients = prune(only([...ings, ...split(product.description).ings])).slice(0, 4);
  const skins = /all skin types|any skin type/.test(text) ? [] : only(SKIN_TYPES.filter(([pattern]) => pattern.test(text)).map(([, arabic]) => arabic));
  const verb = (word: string) => (feminine ? word.replace(/^ي/, "ت") : word);
  const bits: string[] = [];
  if (benefits.length) bits.push(benefits.map((benefit, index) => (index ? "و" : "") + verb(benefit)).join(" "));
  if (ingredients.length) bits.push(`${verb("يحتوي")} على ${ingredients.join(" و")}`);
  if (/all skin types|any skin type/.test(text)) bits.push(`${feminine ? "مناسبة" : "مناسب"} لكل أنواع البشرة`);
  else if (skins.length) bits.push(`${feminine ? "مناسبة" : "مناسب"} للبشرة ${skins.join(" و")}`);
  const subject = head ? head.ar : "هذا المنتج";
  return bits.length ? `${subject} ${bits.join("، ")}.` : `${subject} من عناية Glova.`;
}

/* ---------------------------------------------------------------- public helpers */

export function productName(product: TranslatableProduct, lang: Lang): string {
  if (lang !== "ar") return product.name;
  const own = product.nameAr?.trim();
  if (own) return own;
  return CATALOG_AR.get(norm(product.name))?.name ?? translateProductText(product.name);
}

export function productDescription(product: TranslatableProduct, lang: Lang): string {
  if (lang !== "ar") return product.description;
  const own = product.descriptionAr?.trim();
  if (own) return own;
  return CATALOG_AR.get(norm(product.name))?.description ?? describeInArabic(product);
}

export function productSize(product: TranslatableProduct, lang: Lang): string {
  return lang === "ar" ? translateSize(product.size) : product.size;
}

export function productBadge(product: TranslatableProduct, lang: Lang): string {
  if (lang !== "ar" || !product.badge) return product.badge;
  return BADGE_AR[product.badge.trim().toLowerCase()] ?? translateProductText(product.badge);
}
