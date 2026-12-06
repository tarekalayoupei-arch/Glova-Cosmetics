import { boolean, customType, pgTable, serial, text, integer, timestamp, real, uuid } from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

export const media = pgTable("media", {
  id: uuid("id").primaryKey(),
  mime: text("mime").notNull(),
  bytes: bytea("bytes").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  brand: text("brand").notNull().default(""),
  size: text("size").notNull().default(""),
  category: text("category").notNull(),
  description: text("description").notNull(),
  price: integer("price").notNull(), // fils/cents
  image: text("image").notNull(),
  lifestyleImage: text("lifestyle_image").notNull().default(""),
  rating: real("rating").notNull().default(4.8),
  visible: boolean("visible").notNull().default(true),
  featured: boolean("featured").notNull().default(false),
  stock: integer("stock"), // null means availability is not tracked
  badge: text("badge").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  // Optional Arabic content from the admin. Blank means "translate automatically".
  nameAr: text("name_ar").notNull().default(""),
  descriptionAr: text("description_ar").notNull().default(""),
});

export const enquiries = pgTable("enquiries", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull().default(""),
  type: text("type").notNull().default("general"),
  productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull().default("new"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  address: text("address").notNull(),
  items: text("items").notNull(),
  total: integer("total").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const subscribers = pgTable("subscribers", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const settings = pgTable("settings", {
  id: integer("id").primaryKey(),
  data: text("data").notNull(),
});
