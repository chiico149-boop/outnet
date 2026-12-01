// Extra demo listings (added on top of the first 24). Used by the seed AND by an idempotent migration,
// so existing live databases receive them automatically (matched by their image path).
const S_XL = ['XS', 'S', 'M', 'L', 'XL'];
const EU = ['38', '39', '40', '41', '42', '43', '44'];
const WAIST = ['30', '32', '34', '36', '38'];

module.exports = [
  // Women
  { cat: 'women', seller: 'elan', img: 'p25_floral_wrap_dress', title: 'Emerald Floral Wrap Midi Dress', price: 79, compare: 109, sizes: S_XL, colors: ['Emerald', 'Cream'], stock: 34, featured: true,
    desc: 'A flowing wrap dress in a lightweight floral print with a flattering tie waist, flutter sleeves and a swishy midi hem. Easy to dress up or down all season.' },
  { cat: 'women', seller: 'elan', img: 'p26_black_blazer', title: 'Tailored Black Blazer with Gold Buttons', price: 119, compare: 159, sizes: S_XL, colors: ['Black'], stock: 3,
    desc: 'A sharply tailored single-breasted blazer with structured shoulders, a nipped waist and polished gold-tone buttons. The one piece that makes every outfit look finished.' },
  { cat: 'women', seller: 'elan', img: 'p27_pleated_satin_skirt', title: 'Champagne Pleated Satin Midi Skirt', price: 59, compare: 0, sizes: S_XL, colors: ['Champagne', 'Sage'], stock: 41,
    desc: 'Fluid satin knife-pleats that catch the light with every step. Elasticated comfort waist and a graceful mid-calf length.' },
  // Men
  { cat: 'men', seller: 'urban', img: 'p28_charcoal_chinos', title: 'Slim-Fit Stretch Chino Trousers', price: 54, compare: 72, sizes: WAIST, colors: ['Charcoal', 'Navy', 'Stone'], stock: 58,
    desc: 'Smart-casual chinos cut in a comfortable cotton stretch twill with a slim, tapered leg. Wear them to the office or the weekend.' },
  { cat: 'men', seller: 'urban', img: 'p29_navy_polo', title: 'Classic Navy Piqué Polo Shirt', price: 39, compare: 0, sizes: S_XL, colors: ['Navy', 'White', 'Forest'], stock: 76,
    desc: 'A timeless polo in breathable cotton piqué with a ribbed collar and two-button placket. Soft, durable and always sharp.' },
  { cat: 'men', seller: 'urban', img: 'p30_leather_bomber', title: 'Black Leather Bomber Jacket', price: 229, compare: 299, sizes: S_XL, colors: ['Black'], stock: 9, featured: true,
    desc: 'Buttery soft lambskin leather bomber with ribbed cuffs and hem, a full zip and quilted lining. A wardrobe icon that only gets better with age.' },
  // Shoes
  { cat: 'shoes', seller: 'stride', img: 'p31_brown_loafers', title: 'Polished Leather Penny Loafers', price: 109, compare: 149, sizes: EU, colors: ['Brown', 'Black'], stock: 22,
    desc: 'Hand-finished leather loafers with a cushioned insole and flexible leather sole. Effortlessly smart with or without socks.' },
  { cat: 'shoes', seller: 'stride', img: 'p32_black_ankle_boots', title: 'Black Leather Block-Heel Ankle Boots', price: 129, compare: 169, sizes: ['36', '37', '38', '39', '40', '41'], colors: ['Black'], stock: 17,
    desc: 'Sleek ankle boots with a stable 6cm block heel, side zip and soft leather lining. Walks from desk to dinner in comfort.' },
  { cat: 'shoes', seller: 'stride', img: 'p33_suede_derby', title: 'Tan Suede Derby Lace-Up Shoes', price: 99, compare: 0, sizes: EU, colors: ['Tan', 'Charcoal'], stock: 0,
    desc: 'Soft Italian-style suede derbies with a classic five-eyelet lace-up and a durable rubber-grip sole.' },
  // Bags
  { cat: 'bags', seller: 'luxe', img: 'p34_leather_backpack', title: 'Cognac Leather Everyday Backpack', price: 139, compare: 189, sizes: [], colors: ['Cognac', 'Black'], stock: 19, featured: true,
    desc: 'A roomy full-grain leather backpack with padded laptop sleeve (up to 15"), buckle straps and a hidden back zip pocket.' },
  { cat: 'bags', seller: 'luxe', img: 'p35_red_mini_bag', title: 'Structured Mini Top-Handle Bag in Ruby', price: 95, compare: 135, sizes: [], colors: ['Ruby', 'Black', 'Cream'], stock: 28,
    desc: 'A small statement bag in smooth grained leather with a gold clasp, detachable crossbody strap and suede-lined interior.' },
  { cat: 'bags', seller: 'luxe', img: 'p36_weekender_duffel', title: 'Canvas & Leather Weekender Duffel', price: 119, compare: 159, sizes: [], colors: ['Black/Tan'], stock: 14,
    desc: 'Heavy-duty waxed canvas with leather trims, a roomy main compartment and a separate shoe pocket. Made for quick getaways.' },
  // Watches
  { cat: 'watches', seller: 'luxe', img: 'p37_silver_minimal_watch', title: 'Minimalist Silver Mesh Watch', price: 99, compare: 139, sizes: [], colors: ['Silver'], stock: 31,
    desc: 'A clean white dial, slim case and adjustable stainless-steel mesh strap. Japanese quartz movement, 3 ATM water resistance.' },
  { cat: 'watches', seller: 'luxe', img: 'p38_black_dive_watch', title: 'Black Sport Dive Watch 200M', price: 149, compare: 199, sizes: [], colors: ['Black'], stock: 25,
    desc: 'Rotating bezel, luminous markers and a tough rubber strap. Water resistant to 200 metres, built for adventure.' },
  { cat: 'watches', seller: 'luxe', img: 'p39_rose_gold_watch', title: 'Rose Gold Ladies Dress Watch', price: 119, compare: 169, sizes: [], colors: ['Rose Gold'], stock: 5, featured: true,
    desc: 'Delicate rose-gold plated case with a blush dial and slim strap. A graceful everyday timepiece for any occasion.' },
  // Jewelry
  { cat: 'jewelry', seller: 'elan', img: 'p40_tennis_bracelet', title: 'Crystal Tennis Bracelet', price: 69, compare: 99, sizes: [], colors: ['Silver'], stock: 44,
    desc: 'A brilliant line of sparkling crystals set in rhodium-plated silver with a secure box clasp. Hypoallergenic and tarnish resistant.' },
  { cat: 'jewelry', seller: 'elan', img: 'p41_gold_chain_necklace', title: '18K Gold Plated Cable Chain Necklace', price: 49, compare: 69, sizes: [], colors: ['Gold'], stock: 63,
    desc: 'A timeless cable chain in thick 18K gold plating, 45cm with a 5cm extender. Wear solo or layered.' },
  { cat: 'jewelry', seller: 'elan', img: 'p42_emerald_studs', title: 'Emerald Green Gemstone Stud Earrings', price: 39, compare: 0, sizes: [], colors: ['Gold/Emerald'], stock: 52,
    desc: 'Rich emerald-green stones in a classic four-prong gold setting with secure butterfly backs. Subtle and elegant.' },
  // Accessories
  { cat: 'accessories', seller: 'stride', img: 'p43_leather_belt', title: 'Full-Grain Leather Belt with Gold Buckle', price: 45, compare: 65, sizes: ['85', '90', '95', '100', '105'], colors: ['Brown', 'Black'], stock: 37,
    desc: 'Vegetable-tanned full-grain leather with a brushed gold-tone buckle. Ages beautifully and lasts for years.' },
  { cat: 'accessories', seller: 'stride', img: 'p44_cashmere_gloves', title: 'Cashmere-Blend Gloves with Leather Trim', price: 55, compare: 75, sizes: ['S/M', 'L/XL'], colors: ['Camel', 'Grey'], stock: 21,
    desc: 'Soft cashmere-blend knit gloves with a silky lining and a leather wrist detail. Cosy luxury for cold days.' },
  { cat: 'accessories', seller: 'stride', img: 'p45_leather_wallet', title: 'Black Leather Bifold Wallet', price: 49, compare: 0, sizes: [], colors: ['Black', 'Brown'], stock: 66,
    desc: 'A slim bifold in supple leather with 8 card slots, a note compartment and RFID-blocking lining.' },
  // Sportswear
  { cat: 'sportswear', seller: 'urban', img: 'p46_black_sports_bra', title: 'Medium-Support Performance Sports Bra', price: 32, compare: 44, sizes: S_XL, colors: ['Black', 'Plum'], stock: 48,
    desc: 'Sweat-wicking four-way stretch fabric with removable pads and a racerback cut for freedom of movement.' },
  { cat: 'sportswear', seller: 'urban', img: 'p47_gym_shorts', title: 'Lightweight Training Shorts', price: 29, compare: 0, sizes: S_XL, colors: ['Dark Grey', 'Black', 'Navy'], stock: 83,
    desc: 'Quick-dry breathable shorts with an elastic drawstring waist, zip pocket and an anti-chafe liner-free design.' },
  { cat: 'sportswear', seller: 'urban', img: 'p48_grey_hoodie', title: 'Heather Grey Performance Zip Hoodie', price: 64, compare: 89, sizes: S_XL, colors: ['Heather Grey', 'Black'], stock: 8, featured: true,
    desc: 'Soft brushed-back fleece with a full zip, roomy hood and kangaroo pockets. The warm-up layer you will live in.' },

  // ---- Batch 2 ----
  // Women
  { cat: 'women', seller: 'elan', img: 'p49_linen_shirt', title: 'Relaxed Linen Button-Down Shirt', price: 49, compare: 69, sizes: S_XL, colors: ['White', 'Sky Blue'], stock: 46,
    desc: 'A breathable pure-linen shirt with a relaxed fit, mother-of-pearl style buttons and a soft collar. Wear it tucked in, open over a tee, or as a beach cover-up.' },
  { cat: 'women', seller: 'elan', img: 'p50_wide_leg_trousers', title: 'High-Waist Wide-Leg Tailored Trousers', price: 69, compare: 95, sizes: S_XL, colors: ['Beige', 'Black'], stock: 29,
    desc: 'Fluid crepe trousers with a flattering high waist, front pleats and a long wide leg. Dressy enough for work, easy enough for weekends.' },
  { cat: 'women', seller: 'elan', img: 'p51_burgundy_turtleneck', title: 'Ribbed Merino Turtleneck Sweater', price: 59, compare: 0, sizes: S_XL, colors: ['Burgundy', 'Cream', 'Black'], stock: 33,
    desc: 'A slim ribbed turtleneck in a soft merino blend. Warm without bulk — the layering piece you will reach for every day.' },
  // Men
  { cat: 'men', seller: 'urban', img: 'p52_grey_overcoat', title: 'Charcoal Wool-Blend Overcoat', price: 199, compare: 269, sizes: S_XL, colors: ['Charcoal', 'Navy'], stock: 11, featured: true,
    desc: 'A knee-length overcoat in a heavyweight wool blend with notch lapels, a clean single-breasted front and a full satin lining.' },
  { cat: 'men', seller: 'urban', img: 'p53_white_tee', title: 'Heavyweight Cotton Crew-Neck T-Shirt', price: 24, compare: 0, sizes: S_XL, colors: ['White', 'Black', 'Stone'], stock: 120,
    desc: 'The perfect tee: dense 220gsm combed cotton, a ribbed crew neck that keeps its shape and a clean boxy fit.' },
  { cat: 'men', seller: 'urban', img: 'p54_dark_jeans', title: 'Dark Indigo Slim-Fit Jeans', price: 59, compare: 79, sizes: WAIST, colors: ['Dark Indigo'], stock: 52,
    desc: 'Slim-fit jeans in comfort-stretch selvedge-look denim with a deep indigo wash. Five-pocket styling that goes with everything.' },
  // Shoes
  { cat: 'shoes', seller: 'stride', img: 'p55_navy_slipons', title: 'Navy Canvas Slip-On Shoes', price: 39, compare: 55, sizes: EU, colors: ['Navy', 'Grey'], stock: 64,
    desc: 'Lightweight canvas slip-ons with elastic side gussets, a cushioned footbed and a flexible vulcanised sole.' },
  { cat: 'shoes', seller: 'stride', img: 'p56_leather_sandals_men', title: 'Tan Leather Buckle Sandals', price: 65, compare: 89, sizes: EU, colors: ['Tan', 'Black'], stock: 27,
    desc: 'Two-strap leather sandals with adjustable buckles and a contoured cork-style footbed for all-day summer comfort.' },
  { cat: 'shoes', seller: 'stride', img: 'p57_black_pumps', title: 'Black Patent High-Heel Pumps', price: 89, compare: 125, sizes: ['36', '37', '38', '39', '40', '41'], colors: ['Black'], stock: 4,
    desc: 'Classic pointed-toe pumps in glossy patent leather with a 9cm stiletto heel and a padded insole.' },
  // Bags
  { cat: 'bags', seller: 'luxe', img: 'p58_black_work_tote', title: 'Structured Leather Work Tote', price: 149, compare: 199, sizes: [], colors: ['Black', 'Tan'], stock: 18,
    desc: 'A roomy structured tote in pebbled leather with a zip-top, interior organiser pockets and a padded 14" laptop sleeve.' },
  { cat: 'bags', seller: 'luxe', img: 'p59_straw_beach_tote', title: 'Woven Straw Beach Tote', price: 45, compare: 0, sizes: [], colors: ['Natural'], stock: 40,
    desc: 'Hand-woven natural straw with leather handles and a lined interior with a zip pocket. Summer holidays, sorted.' },
  { cat: 'bags', seller: 'luxe', img: 'p60_leather_belt_bag', title: 'Leather Belt Bag with Gold Zip', price: 55, compare: 75, sizes: [], colors: ['Black', 'Cream'], stock: 35,
    desc: 'A compact belt bag in smooth leather that can be worn at the waist or across the chest. Fits phone, cards and keys.' },
  // Watches
  { cat: 'watches', seller: 'luxe', img: 'p61_skeleton_watch', title: 'Automatic Skeleton Watch', price: 179, compare: 239, sizes: [], colors: ['Silver/Brown'], stock: 12,
    desc: 'A self-winding automatic movement visible through the skeleton dial. Sapphire-style crystal and genuine leather strap.' },
  { cat: 'watches', seller: 'luxe', img: 'p62_green_dial_watch', title: 'Emerald Sunburst Dial Steel Watch', price: 129, compare: 175, sizes: [], colors: ['Steel/Green'], stock: 23,
    desc: 'A stainless-steel bracelet watch with a rich emerald sunburst dial, date window and 5 ATM water resistance.' },
  { cat: 'watches', seller: 'luxe', img: 'p63_black_smartwatch', title: 'Fitness Smartwatch with Heart-Rate Monitor', price: 79, compare: 109, sizes: [], colors: ['Black'], stock: 57,
    desc: 'Track steps, sleep and heart rate, get notifications on your wrist and enjoy up to 7 days of battery life. Water resistant.' },
  // Jewelry
  { cat: 'jewelry', seller: 'elan', img: 'p64_pearl_drop_earrings', title: 'Freshwater Pearl Drop Earrings', price: 42, compare: 58, sizes: [], colors: ['Gold/Pearl'], stock: 38,
    desc: 'Lustrous freshwater pearls hanging from 18K gold-plated hooks. Light, elegant and perfect for weddings or every day.' },
  { cat: 'jewelry', seller: 'elan', img: 'p65_silver_chain_bracelet', title: 'Sterling Silver Curb Chain Bracelet', price: 52, compare: 0, sizes: [], colors: ['Silver'], stock: 45,
    desc: 'A substantial curb-chain bracelet in 925 sterling silver with a lobster clasp. Unisex, 19cm with extender.' },
  { cat: 'jewelry', seller: 'elan', img: 'p66_gold_bangle_set', title: 'Stackable Gold Bangle Set of 3', price: 36, compare: 52, sizes: [], colors: ['Gold'], stock: 71,
    desc: 'Three slim polished bangles in 18K gold plating. Wear them together for a layered look or separately.' },
  // Accessories
  { cat: 'accessories', seller: 'stride', img: 'p67_tweed_flat_cap', title: 'Herringbone Tweed Flat Cap', price: 35, compare: 49, sizes: ['M', 'L', 'XL'], colors: ['Brown', 'Grey'], stock: 26,
    desc: 'A classic eight-panel flat cap in wool-blend herringbone tweed with a quilted lining.' },
  { cat: 'accessories', seller: 'stride', img: 'p68_tortoise_sunglasses', title: 'Tortoiseshell Cat-Eye Sunglasses', price: 34, compare: 49, sizes: [], colors: ['Tortoise'], stock: 48,
    desc: 'Retro cat-eye frames in a rich tortoiseshell finish with UV400 gradient lenses and a protective case.' },
  { cat: 'accessories', seller: 'stride', img: 'p69_plaid_wool_scarf', title: 'Plaid Wool-Blend Scarf', price: 39, compare: 0, sizes: [], colors: ['Red/Navy', 'Green/Black'], stock: 3,
    desc: 'An oversized soft plaid scarf with fringed ends. Warm, generous and easy to wear as a wrap.' },
  // Sportswear
  { cat: 'sportswear', seller: 'urban', img: 'p70_mens_performance_tee', title: 'Quick-Dry Performance T-Shirt', price: 27, compare: 36, sizes: S_XL, colors: ['Black', 'Navy'], stock: 90,
    desc: 'Moisture-wicking, breathable and anti-odour fabric with flatlock seams. Built for runs, workouts and daily wear.' },
  { cat: 'sportswear', seller: 'urban', img: 'p71_neon_windbreaker', title: 'Lightweight Hooded Windbreaker', price: 49, compare: 69, sizes: S_XL, colors: ['Neon Lime', 'Black'], stock: 31,
    desc: 'Packable water-resistant windbreaker with a hood, zip pockets and reflective details for early runs.' },
  { cat: 'sportswear', seller: 'urban', img: 'p72_yoga_mat', title: 'Non-Slip Yoga Mat 6mm with Strap', price: 29, compare: 39, sizes: [], colors: ['Purple', 'Black', 'Teal'], stock: 54,
    desc: 'Cushioned 6mm eco-friendly mat with a non-slip texture on both sides and a carry strap included.' },
];
