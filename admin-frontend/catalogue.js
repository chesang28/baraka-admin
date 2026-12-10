/* Starter catalogue: common items for a Kenyan furniture, fabric, foam and upholstery shop.
   The owner ticks what the shop sells and types the prices; nothing is added without a price. */
window.STARTER_CATALOGUE = [
  // Mattresses & foam
  ...['3x6 (90×190 cm) 4 inch', '3.5x6 4 inch', '4x6 6 inch', '4.5x6 6 inch', '5x6 8 inch', '6x6 8 inch', '3x6 school/boarding 4 inch']
    .map(s => ({ name: `Mattress ${s}`, category: 'Mattresses & Cushions', unit: 'piece' })),
  ...['1 inch', '2 inch', '3 inch', '4 inch', '6 inch'].map(t => ({ name: `Foam sheet ${t} 72x48`, category: 'Mattresses & Cushions', unit: 'sheet', size: '72x48' })),
  { name: 'Foam sheet 4 inch 72x72', category: 'Mattresses & Cushions', unit: 'sheet', size: '72x72' },
  { name: 'Foam chips (bag)', category: 'Mattresses & Cushions', unit: 'bag' },
  { name: 'Fibre / polyester filling', category: 'Mattresses & Cushions', unit: 'kg' },
  { name: 'Pillow (fibre)', category: 'Mattresses & Cushions', unit: 'piece' },
  { name: 'Cushion insert 18x18', category: 'Mattresses & Cushions', unit: 'piece' },
  { name: 'Mattress cover (zip) 4x6', category: 'Mattresses & Cushions', unit: 'piece' },
  // Fabrics & leather
  ...['Velvet', 'Crushed velvet', 'Suede', 'Chenille', 'Linen-look', 'Jacquard', 'Leatherette (PU)', 'Curtain fabric', 'Sheer curtain', 'Blackout curtain', 'Lining (calico)', 'Canvas', 'Mattress ticking']
    .map(n => ({ name: n, category: n.startsWith('Leatherette') ? 'Elite Furniture Leather' : 'Premium Fabrics', unit: 'metre', units: [{ name: 'roll (50 m)', factor: 50 }] })),
  { name: 'Genuine leather hide', category: 'Elite Furniture Leather', unit: 'piece' },
  { name: 'PVC leather (marine)', category: 'Elite Furniture Leather', unit: 'metre' },
  // Upholstery supplies
  ...['Contact glue 1L', 'Contact glue 4L', 'Wood glue 1L', 'Spray adhesive'].map(n => ({ name: n, category: 'Other', unit: 'piece' })),
  { name: 'Upholstery staples (box)', category: 'Other', unit: 'box' },
  { name: 'Upholstery tacks / nails', category: 'Other', unit: 'kg', units: [{ name: '¼ kg', factor: 0.25 }] },
  { name: 'Decorative nail heads (box)', category: 'Other', unit: 'box' },
  { name: 'Webbing (rubber)', category: 'Other', unit: 'metre', units: [{ name: 'roll', factor: 50 }] },
  { name: 'Jute webbing', category: 'Other', unit: 'metre' },
  { name: 'Hessian', category: 'Other', unit: 'metre' },
  { name: 'Wadding / batting', category: 'Other', unit: 'metre' },
  { name: 'Zips (continuous)', category: 'Other', unit: 'metre' },
  { name: 'Zip sliders', category: 'Other', unit: 'piece', units: [{ name: 'dozen', factor: 12 }] },
  { name: 'Sewing thread (cone)', category: 'Other', unit: 'piece' },
  { name: 'Piping cord', category: 'Other', unit: 'metre' },
  { name: 'Velcro', category: 'Other', unit: 'metre' },
  { name: 'Sofa legs (set of 4)', category: 'Cabinetry & Joinery Hardware', unit: 'set' },
  { name: 'Sofa springs (zig-zag)', category: 'Cabinetry & Joinery Hardware', unit: 'piece' },
  { name: 'Curtain rail', category: 'Cabinetry & Joinery Hardware', unit: 'length' },
  { name: 'Curtain hooks (pack)', category: 'Other', unit: 'box' },
  { name: 'Curtain rings (pack)', category: 'Other', unit: 'box' },
  // Timber, boards & fixings for furniture
  ...['1 inch', '1.5 inch', '2 inch', '2.5 inch', '3 inch', '4 inch'].map(s => ({ name: `Wire nails ${s}`, category: 'Cabinetry & Joinery Hardware', unit: 'kg', units: [{ name: '½ kg', factor: 0.5 }] })),
  { name: 'Panel pins', category: 'Cabinetry & Joinery Hardware', unit: 'kg' },
  { name: 'Wood screws (box)', category: 'Cabinetry & Joinery Hardware', unit: 'box' },
  { name: 'Wall plugs (pack)', category: 'Cabinetry & Joinery Hardware', unit: 'box' },
  { name: 'Timber 2x2', category: 'Cabinetry & Joinery Hardware', unit: 'length' },
  { name: 'Timber 2x3', category: 'Cabinetry & Joinery Hardware', unit: 'length' },
  { name: 'Timber 2x4', category: 'Cabinetry & Joinery Hardware', unit: 'length' },
  { name: 'Plywood 4x8 6 mm', category: 'Cabinetry & Joinery Hardware', unit: 'sheet' },
  { name: 'Plywood 4x8 12 mm', category: 'Cabinetry & Joinery Hardware', unit: 'sheet' },
  { name: 'Blockboard 4x8 18 mm', category: 'Cabinetry & Joinery Hardware', unit: 'sheet' },
  { name: 'MDF board 4x8', category: 'Cabinetry & Joinery Hardware', unit: 'sheet' },
  { name: 'Chipboard 4x8', category: 'Cabinetry & Joinery Hardware', unit: 'sheet' },
  { name: 'Hardboard 4x8', category: 'Cabinetry & Joinery Hardware', unit: 'sheet' },
  // Cabinet & door hardware
  ...['Butt hinges 3 inch (pair)', 'Butt hinges 4 inch (pair)', 'Concealed cabinet hinges (pair)', 'Drawer runners (pair)'].map(n => ({ name: n, category: 'Cabinetry & Joinery Hardware', unit: 'pair' })),
  ...['Door lock (2-lever)', 'Door lock (3-lever)', 'Padlock', 'Tower bolt', 'Barrel bolt', 'Door handle set', 'Cabinet handle', 'Cabinet knob', 'Hasp & staple', 'Door stopper', 'Magnetic catch']
    .map(n => ({ name: n, category: 'Cabinetry & Joinery Hardware', unit: 'piece' })),
  // Paint & finishing
  ...['Gloss paint 1L', 'Wood varnish 1L', 'Wood stain 1L', 'Wood sealer 1L', 'Thinner 1L', 'Turpentine 1L']
    .map(n => ({ name: n, category: 'Other', unit: 'piece' })),
  ...['Paint brush 2 inch', 'Paint brush 4 inch', 'Sandpaper (sheet)', 'Masking tape', 'Wood filler'].map(n => ({ name: n, category: 'Other', unit: 'piece' })),
  // Tools
  ...['Claw hammer', 'Upholstery hammer (magnetic)', 'Handsaw', 'Tape measure 5 m', 'Screwdriver set', 'Pliers', 'Staple gun', 'Webbing stretcher', 'Scissors (upholstery)', 'Utility knife', 'Wood chisel']
    .map(n => ({ name: n, category: 'Other', unit: 'piece' })),
];
