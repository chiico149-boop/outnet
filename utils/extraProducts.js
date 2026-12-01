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
];
