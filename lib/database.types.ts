export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      addresses: {
        Row: {
          city: string
          country: string
          created_at: string
          full_name: string
          id: string
          is_default: boolean
          line1: string
          user_id: string
        }
        Insert: {
          city: string
          country: string
          created_at?: string
          full_name: string
          id?: string
          is_default?: boolean
          line1: string
          user_id: string
        }
        Update: {
          city?: string
          country?: string
          created_at?: string
          full_name?: string
          id?: string
          is_default?: boolean
          line1?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "addresses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_settings: {
        Row: {
          marketing_email: boolean
          notify_email: boolean
          notify_push: boolean
          notify_whatsapp: boolean
          phone: string
          updated_at: string
          user_id: string
        }
        Insert: {
          marketing_email?: boolean
          notify_email?: boolean
          notify_push?: boolean
          notify_whatsapp?: boolean
          phone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          marketing_email?: boolean
          notify_email?: boolean
          notify_push?: boolean
          notify_whatsapp?: boolean
          phone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_proofs: {
        Row: {
          amount: number | null
          bank_reference: string
          created_at: string
          file_name: string | null
          file_path: string | null
          id: string
          layby_id: string | null
          order_id: string | null
          payment_id: string | null
          reference: string
          staff_note: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount?: number | null
          bank_reference?: string
          created_at?: string
          file_name?: string | null
          file_path?: string | null
          id?: string
          layby_id?: string | null
          order_id?: string | null
          payment_id?: string | null
          reference: string
          staff_note?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number | null
          bank_reference?: string
          created_at?: string
          file_name?: string | null
          file_path?: string | null
          id?: string
          layby_id?: string | null
          order_id?: string | null
          payment_id?: string | null
          reference?: string
          staff_note?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      return_requests: {
        Row: {
          created_at: string
          id: string
          items: Json
          kind: string
          order_id: string
          reason: string
          source: string
          staff_note: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          items?: Json
          kind: string
          order_id: string
          reason?: string
          source?: string
          staff_note?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          items?: Json
          kind?: string
          order_id?: string
          reason?: string
          source?: string
          staff_note?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cart_items: {
        Row: {
          created_at: string
          id: string
          product_id: string
          qty: number
          size: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          qty: number
          size: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          qty?: number
          size?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          blurb: string
          featured: boolean
          name: string
          slug: string
          sort_order: number
        }
        Insert: {
          blurb?: string
          featured?: boolean
          name: string
          slug: string
          sort_order?: number
        }
        Update: {
          blurb?: string
          featured?: boolean
          name?: string
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      creators: {
        Row: {
          active: boolean
          created_at: string
          email: string
          id: string
          name: string
          notes: string | null
          payout_details: string | null
          rate: number
          slug: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          email: string
          id?: string
          name: string
          notes?: string | null
          payout_details?: string | null
          rate?: number
          slug: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          email?: string
          id?: string
          name?: string
          notes?: string | null
          payout_details?: string | null
          rate?: number
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      creator_clicks: {
        Row: {
          created_at: string
          creator_id: string
          id: number
        }
        Insert: {
          created_at?: string
          creator_id: string
          id?: number
        }
        Update: {
          created_at?: string
          creator_id?: string
          id?: number
        }
        Relationships: []
      }
      creator_commissions: {
        Row: {
          amount: number
          base_amount: number
          created_at: string
          creator_id: string
          id: string
          order_id: string
          payment_id: string | null
          payout_id: string | null
          rate: number
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          amount: number
          base_amount: number
          created_at?: string
          creator_id: string
          id?: string
          order_id: string
          payment_id?: string | null
          payout_id?: string | null
          rate: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          base_amount?: number
          created_at?: string
          creator_id?: string
          id?: string
          order_id?: string
          payment_id?: string | null
          payout_id?: string | null
          rate?: number
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: []
      }
      creator_old_slugs: {
        Row: {
          created_at: string
          creator_id: string
          slug: string
        }
        Insert: {
          created_at?: string
          creator_id: string
          slug: string
        }
        Update: {
          created_at?: string
          creator_id?: string
          slug?: string
        }
        Relationships: []
      }
      creator_payouts: {
        Row: {
          amount: number
          created_at: string
          creator_id: string
          id: string
          paid_by: string | null
          reference: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          creator_id: string
          id?: string
          paid_by?: string | null
          reference?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          creator_id?: string
          id?: string
          paid_by?: string | null
          reference?: string | null
        }
        Relationships: []
      }
      discount_codes: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          rate: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          rate: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          rate?: number
          updated_at?: string
        }
        Relationships: []
      }
      order_notifications: {
        Row: {
          created_at: string
          error: string | null
          id: string
          kind: string
          order_id: string
          recipient: string
          sent_at: string | null
        }
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          order_id: string
          recipient?: string
          sent_at?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          order_id?: string
          recipient?: string
          sent_at?: string | null
        }
        Relationships: []
      }
      stock_notifications: {
        Row: {
          created_at: string
          customer_name: string | null
          email: string
          id: string
          last_error: string | null
          notified_at: string | null
          product_code: string
          product_name: string
          size: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          customer_name?: string | null
          email: string
          id?: string
          last_error?: string | null
          notified_at?: string | null
          product_code: string
          product_name: string
          size?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          customer_name?: string | null
          email?: string
          id?: string
          last_error?: string | null
          notified_at?: string | null
          product_code?: string
          product_name?: string
          size?: string
          user_id?: string | null
        }
        Relationships: []
      }
      layby_notifications: {
        Row: {
          created_at: string
          error: string | null
          id: string
          kind: string
          layby_id: string
          recipient: string
          sent_at: string | null
        }
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          layby_id: string
          recipient?: string
          sent_at?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          layby_id?: string
          recipient?: string
          sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "layby_notifications_layby_id_fkey"
            columns: ["layby_id"]
            isOneToOne: false
            referencedRelation: "laybys"
            referencedColumns: ["id"]
          },
        ]
      }
      layby_payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          kind: string
          layby_id: string
          method: string
          payment_id: string | null
          recorded_by: string | null
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          kind?: string
          layby_id: string
          method: string
          payment_id?: string | null
          recorded_by?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          kind?: string
          layby_id?: string
          method?: string
          payment_id?: string | null
          recorded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "layby_payments_layby_id_fkey"
            columns: ["layby_id"]
            isOneToOne: false
            referencedRelation: "laybys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "layby_payments_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
        ]
      }
      laybys: {
        Row: {
          accepted_at: string | null
          accepted_ip: string | null
          cancel_fee: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          completed_at: string | null
          email: string
          final_due_at: string
          id: string
          last_payment_at: string | null
          name: string
          opened_at: string
          order_id: string
          paid: number
          phone: string | null
          refund_amount: number | null
          refund_done_at: string | null
          refund_done_by: string | null
          status: string
          total: number
          user_id: string | null
        }
        Insert: {
          accepted_at?: string | null
          accepted_ip?: string | null
          cancel_fee?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          completed_at?: string | null
          email: string
          final_due_at: string
          id: string
          last_payment_at?: string | null
          name: string
          opened_at?: string
          order_id: string
          paid?: number
          phone?: string | null
          refund_amount?: number | null
          refund_done_at?: string | null
          refund_done_by?: string | null
          status?: string
          total: number
          user_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          accepted_ip?: string | null
          cancel_fee?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          completed_at?: string | null
          email?: string
          final_due_at?: string
          id?: string
          last_payment_at?: string | null
          name?: string
          opened_at?: string
          order_id?: string
          paid?: number
          phone?: string | null
          refund_amount?: number | null
          refund_done_at?: string | null
          refund_done_by?: string | null
          status?: string
          total?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "laybys_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      odoo_sync: {
        Row: {
          alerted_at: string | null
          attempts: number
          data: Json | null
          kind: string
          message: string | null
          odoo_id: number | null
          odoo_model: string | null
          site_id: string
          state: string
          synced: string | null
          updated_at: string
        }
        Insert: {
          alerted_at?: string | null
          attempts?: number
          data?: Json | null
          kind: string
          message?: string | null
          odoo_id?: number | null
          odoo_model?: string | null
          site_id: string
          state?: string
          synced?: string | null
          updated_at?: string
        }
        Update: {
          alerted_at?: string | null
          attempts?: number
          data?: Json | null
          kind?: string
          message?: string | null
          odoo_id?: number | null
          odoo_model?: string | null
          site_id?: string
          state?: string
          synced?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      odoo_sync_wake: {
        Row: {
          dirty_at: string
          id: boolean
          synced_at: string
        }
        Insert: {
          dirty_at?: string
          id?: boolean
          synced_at?: string
        }
        Update: {
          dirty_at?: string
          id?: boolean
          synced_at?: string
        }
        Relationships: []
      }
      opening_coupons: {
        Row: {
          code: string
          created_at: string
          lead_id: string
          order_id: string | null
          rate: number
          redeemed_at: string | null
          redeemed_by: string | null
          redeemed_channel: string | null
          valid_from: string
          valid_until: string
        }
        Insert: {
          code: string
          created_at?: string
          lead_id: string
          order_id?: string | null
          rate?: number
          redeemed_at?: string | null
          redeemed_by?: string | null
          redeemed_channel?: string | null
          valid_from?: string
          valid_until?: string
        }
        Update: {
          code?: string
          created_at?: string
          lead_id?: string
          order_id?: string | null
          rate?: number
          redeemed_at?: string | null
          redeemed_by?: string | null
          redeemed_channel?: string | null
          valid_from?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "opening_coupons_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: true
            referencedRelation: "opening_leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opening_coupons_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      opening_emails: {
        Row: {
          created_at: string
          error: string | null
          id: string
          kind: string
          lead_id: string
          sent_at: string | null
        }
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          lead_id: string
          sent_at?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          lead_id?: string
          sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "opening_emails_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "opening_leads"
            referencedColumns: ["id"]
          },
        ]
      }
      opening_leads: {
        Row: {
          buys_for: string[]
          created_at: string
          draws: string[]
          email: string
          id: string
          marketing_consent: boolean
          name: string
          notes: string | null
          org_name: string | null
          org_role: string | null
          org_size: string | null
          privacy_consent: boolean
          spend: string | null
          sports: string[]
          town: string
          unsubscribed_at: string | null
          wants: string[]
          whatsapp: string
          wish_code: string | null
        }
        Insert: {
          buys_for?: string[]
          created_at?: string
          draws?: string[]
          email: string
          id?: string
          marketing_consent?: boolean
          name: string
          notes?: string | null
          org_name?: string | null
          org_role?: string | null
          org_size?: string | null
          privacy_consent?: boolean
          spend?: string | null
          sports?: string[]
          town: string
          unsubscribed_at?: string | null
          wants?: string[]
          whatsapp: string
          wish_code?: string | null
        }
        Update: {
          buys_for?: string[]
          created_at?: string
          draws?: string[]
          email?: string
          id?: string
          marketing_consent?: boolean
          name?: string
          notes?: string | null
          org_name?: string | null
          org_role?: string | null
          org_size?: string | null
          privacy_consent?: boolean
          spend?: string | null
          sports?: string[]
          town?: string
          unsubscribed_at?: string | null
          wants?: string[]
          whatsapp?: string
          wish_code?: string | null
        }
        Relationships: []
      }
      order_items: {
        Row: {
          code: string
          id: string
          name: string
          order_id: string
          product_id: string | null
          qty: number
          size: string
          unit_price: number
        }
        Insert: {
          code: string
          id?: string
          name: string
          order_id: string
          product_id?: string | null
          qty: number
          size: string
          unit_price: number
        }
        Update: {
          code?: string
          id?: string
          name?: string
          order_id?: string
          product_id?: string | null
          qty?: number
          size?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          address: string
          city: string
          country: string
          courier: string | null
          created_at: string
          discount_amount: number
          discount_code: string | null
          discount_rate: number
          due_at: string | null
          email: string
          full_name: string
          id: string
          invoice_last_error: string | null
          invoice_sent_at: string | null
          notes: string | null
          phone: string | null
          shipping_cost: number
          shipping_method: string
          status: Database["public"]["Enums"]["order_status"]
          stock_short: boolean
          subtotal: number
          total: number
          tracking_number: string | null
          updated_at: string
          user_id: string | null
          vat_amount: number
          vat_rate: number
        }
        Insert: {
          address: string
          city: string
          country: string
          courier?: string | null
          created_at?: string
          discount_amount?: number
          discount_code?: string | null
          discount_rate?: number
          due_at?: string | null
          email: string
          full_name: string
          id: string
          invoice_last_error?: string | null
          invoice_sent_at?: string | null
          notes?: string | null
          phone?: string | null
          shipping_cost?: number
          shipping_method: string
          status?: Database["public"]["Enums"]["order_status"]
          stock_short?: boolean
          subtotal: number
          total: number
          tracking_number?: string | null
          updated_at?: string
          user_id?: string | null
          vat_amount?: number
          vat_rate?: number
        }
        Update: {
          address?: string
          city?: string
          country?: string
          courier?: string | null
          created_at?: string
          discount_amount?: number
          discount_code?: string | null
          discount_rate?: number
          due_at?: string | null
          email?: string
          full_name?: string
          id?: string
          invoice_last_error?: string | null
          invoice_sent_at?: string | null
          notes?: string | null
          phone?: string | null
          shipping_cost?: number
          shipping_method?: string
          status?: Database["public"]["Enums"]["order_status"]
          stock_short?: boolean
          subtotal?: number
          total?: number
          tracking_number?: string | null
          updated_at?: string
          user_id?: string | null
          vat_amount?: number
          vat_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          company_ref: string
          created_at: string
          currency: string
          customer_email: string | null
          customer_name: string | null
          id: string
          order_id: string | null
          paid_at: string | null
          payload: Json | null
          product_code: string
          provider: string
          raw_verify: string | null
          status: string
          trans_ref: string | null
          trans_token: string | null
          updated_at: string
          user_id: string | null
          verify_result: string | null
        }
        Insert: {
          amount: number
          company_ref: string
          created_at?: string
          currency?: string
          customer_email?: string | null
          customer_name?: string | null
          id?: string
          order_id?: string | null
          paid_at?: string | null
          payload?: Json | null
          product_code: string
          provider?: string
          raw_verify?: string | null
          status?: string
          trans_ref?: string | null
          trans_token?: string | null
          updated_at?: string
          user_id?: string | null
          verify_result?: string | null
        }
        Update: {
          amount?: number
          company_ref?: string
          created_at?: string
          currency?: string
          customer_email?: string | null
          customer_name?: string | null
          id?: string
          order_id?: string | null
          paid_at?: string | null
          payload?: Json | null
          product_code?: string
          provider?: string
          raw_verify?: string | null
          status?: string
          trans_ref?: string | null
          trans_token?: string | null
          updated_at?: string
          user_id?: string | null
          verify_result?: string | null
        }
        Relationships: []
      }
      product_sizes: {
        Row: {
          id: string
          product_id: string
          size: string
          stock: number
        }
        Insert: {
          id?: string
          product_id: string
          size: string
          stock?: number
        }
        Update: {
          id?: string
          product_id?: string
          size?: string
          stock?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_sizes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          available: boolean
          badge: Database["public"]["Enums"]["product_badge"] | null
          category_slug: string
          code: string
          content_changed_at: string | null
          created_at: string
          currency: string
          description: string
          display_name: string
          gender: Database["public"]["Enums"]["gender"]
          hubs: string[]
          id: string
          image_url: string
          images: string[]
          item: string
          name: string
          pack_size: number | null
          price: number
          sell_as: string | null
          sheet_category: string | null
          stock_qty: number
          subcategory: string
          title: string
          unit_price: number
          updated_at: string
        }
        Insert: {
          available?: boolean
          badge?: Database["public"]["Enums"]["product_badge"] | null
          category_slug: string
          code: string
          content_changed_at?: string | null
          created_at?: string
          currency?: string
          description?: string
          display_name: string
          gender: Database["public"]["Enums"]["gender"]
          hubs?: string[]
          id: string
          image_url: string
          images?: string[]
          item: string
          name: string
          pack_size?: number | null
          price: number
          sell_as?: string | null
          sheet_category?: string | null
          stock_qty?: number
          subcategory: string
          title: string
          unit_price: number
          updated_at?: string
        }
        Update: {
          available?: boolean
          badge?: Database["public"]["Enums"]["product_badge"] | null
          category_slug?: string
          code?: string
          content_changed_at?: string | null
          created_at?: string
          currency?: string
          description?: string
          display_name?: string
          gender?: Database["public"]["Enums"]["gender"]
          hubs?: string[]
          id?: string
          image_url?: string
          images?: string[]
          item?: string
          name?: string
          pack_size?: number | null
          price?: number
          sell_as?: string | null
          sheet_category?: string | null
          stock_qty?: number
          subcategory?: string
          title?: string
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_slug_fkey"
            columns: ["category_slug"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["slug"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string | null
          created_at: string
          endpoint: string | null
          expo_token: string | null
          id: string
          p256dh: string | null
          platform: Database["public"]["Enums"]["push_platform"]
          user_agent: string
          user_id: string
        }
        Insert: {
          auth?: string | null
          created_at?: string
          endpoint?: string | null
          expo_token?: string | null
          id?: string
          p256dh?: string | null
          platform?: Database["public"]["Enums"]["push_platform"]
          user_agent?: string
          user_id: string
        }
        Update: {
          auth?: string | null
          created_at?: string
          endpoint?: string | null
          expo_token?: string | null
          id?: string
          p256dh?: string | null
          platform?: Database["public"]["Enums"]["push_platform"]
          user_agent?: string
          user_id?: string
        }
        Relationships: []
      }
      rate_limits: {
        Row: {
          hits: number
          key: string
          window_start: string
        }
        Insert: {
          hits?: number
          key: string
          window_start: string
        }
        Update: {
          hits?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      stock_sync_runs: {
        Row: {
          applied_by: string | null
          created_at: string
          filename: string
          id: string
          matched: number
          unmatched_codes: string[]
        }
        Insert: {
          applied_by?: string | null
          created_at?: string
          filename?: string
          id?: string
          matched?: number
          unmatched_codes?: string[]
        }
        Update: {
          applied_by?: string | null
          created_at?: string
          filename?: string
          id?: string
          matched?: number
          unmatched_codes?: string[]
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          full_name?: string
          id: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: []
      }
      shipping_methods: {
        Row: {
          cost: number
          id: string
          max_days: number | null
          name: string
          sort_order: number
        }
        Insert: {
          cost?: number
          id: string
          max_days?: number | null
          name: string
          sort_order?: number
        }
        Update: {
          cost?: number
          id?: string
          max_days?: number | null
          name?: string
          sort_order?: number
        }
        Relationships: []
      }
      bag_quotations: {
        Row: {
          created_at: string
          currency: string
          email: string | null
          emailed_at: string | null
          id: string
          item_count: number
          items: Json
          subtotal: number
          token: string
        }
        Insert: {
          created_at?: string
          currency?: string
          email?: string | null
          emailed_at?: string | null
          id: string
          item_count: number
          items: Json
          subtotal: number
          token: string
        }
        Update: {
          created_at?: string
          currency?: string
          email?: string | null
          emailed_at?: string | null
          id?: string
          item_count?: number
          items?: Json
          subtotal?: number
          token?: string
        }
        Relationships: []
      }
      teamwear_quotes: {
        Row: {
          created_at: string
          email: string
          id: string
          name: string
          notes: string
          organisation: string
          players: string
          sizes: string
          sport: string
          status: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          name: string
          notes?: string
          organisation?: string
          players?: string
          sizes?: string
          sport?: string
          status?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          name?: string
          notes?: string
          organisation?: string
          players?: string
          sizes?: string
          sport?: string
          status?: string
        }
        Relationships: []
      }
      site_settings: {
        Row: {
          hero_body: string
          hero_title: string
          id: number
          spotlight_codes: string[]
          tagline: string
          updated_at: string
        }
        Insert: {
          hero_body?: string
          hero_title?: string
          id?: number
          spotlight_codes?: string[]
          tagline?: string
          updated_at?: string
        }
        Update: {
          hero_body?: string
          hero_title?: string
          id?: number
          spotlight_codes?: string[]
          tagline?: string
          updated_at?: string
        }
        Relationships: []
      }
      wishlist_items: {
        Row: {
          created_at: string
          product_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wishlist_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wishlist_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      creator_commission_details: {
        Row: {
          amount: number | null
          available_at: string | null
          base_amount: number | null
          created_at: string | null
          creator_id: string | null
          customer_name: string | null
          id: string | null
          is_layby: boolean | null
          order_id: string | null
          order_status: string | null
          payment_id: string | null
          payout_id: string | null
          rate: number | null
          status: string | null
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Relationships: []
      }
      storefront_catalog: {
        Row: {
          available: boolean | null
          badge: Database["public"]["Enums"]["product_badge"] | null
          category_slug: string | null
          code: string | null
          currency: string | null
          description: string | null
          display_name: string | null
          gender: Database["public"]["Enums"]["gender"] | null
          hubs: string[] | null
          id: string | null
          image_url: string | null
          images: string[] | null
          item: string | null
          name: string | null
          pack_size: number | null
          price: number | null
          sell_as: string | null
          sheet_category: string | null
          sizes: Json | null
          stock_qty: number | null
          subcategory: string | null
          title: string | null
          unit_price: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      _sync_upsert_products: { Args: { rows: Json }; Returns: number }
      _sync_upsert_sizes: { Args: { rows: Json }; Returns: number }
      apply_layby_payment: {
        Args: { p_payment_id: string }
        Returns: {
          accepted_at: string | null
          accepted_ip: string | null
          cancel_fee: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          completed_at: string | null
          email: string
          final_due_at: string
          id: string
          last_payment_at: string | null
          name: string
          opened_at: string
          order_id: string
          paid: number
          phone: string | null
          refund_amount: number | null
          refund_done_at: string | null
          refund_done_by: string | null
          status: string
          total: number
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "laybys"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      apply_order_stock: { Args: { p_order_id: string }; Returns: boolean }
      apply_repo_stock_batch: {
        Args: { p_products?: Json; p_sizes?: Json }
        Returns: Json
      }
      consume_rate_limit: {
        Args: { p_key: string; p_max: number; p_window_seconds?: number }
        Returns: boolean
      }
      delete_my_account: { Args: never; Returns: undefined }
      fulfill_paid_payment: { Args: { p_payment_id: string }; Returns: string }
      apply_stock_sync: {
        Args: { p_filename?: string; p_rows: Json; p_unmatched?: string[] }
        Returns: Json
      }
      is_admin: { Args: never; Returns: boolean }
      replace_product_sizes: {
        Args: { p_product_id: string; p_sizes: Json }
        Returns: number
      }
      storefront_overlay: { Args: never; Returns: Json }
      storefront_catalog_page: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: {
          available: boolean | null
          badge: Database["public"]["Enums"]["product_badge"] | null
          category_slug: string | null
          code: string | null
          currency: string | null
          description: string | null
          display_name: string | null
          gender: Database["public"]["Enums"]["gender"] | null
          hubs: string[] | null
          id: string | null
          image_url: string | null
          images: string[] | null
          item: string | null
          name: string | null
          pack_size: number | null
          price: number | null
          sell_as: string | null
          sheet_category: string | null
          sizes: Json | null
          stock_qty: number | null
          subcategory: string | null
          title: string | null
          unit_price: number | null
        }[]
      }
      claim_creator_link: { Args: { p_slug: string }; Returns: string }
      creator_slug_available: { Args: { p_slug: string }; Returns: boolean }
      rename_my_creator_link: { Args: { p_slug: string }; Returns: string }
      creator_record_payout: {
        Args: { p_creator_id: string; p_reference: string }
        Returns: {
          amount: number
          created_at: string
          creator_id: string
          id: string
          paid_by: string | null
          reference: string | null
        }
        SetofOptions: {
          from: "*"
          to: "creator_payouts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      creator_set_commission_void: {
        Args: { p_commission_id: string; p_reason: string; p_void: boolean }
        Returns: undefined
      }
      creator_stats: {
        Args: Record<string, never>
        Returns: {
          approved: number
          clicks: number
          clicks_30d: number
          creator_id: string
          orders: number
          paid: number
          pending: number
          sales: number
        }[]
      }
      my_creator_dashboard: { Args: Record<string, never>; Returns: Json }
      discount_use_counts: {
        Args: Record<string, never>
        Returns: {
          code: string
          used_count: number
        }[]
      }
      place_order: {
        Args: {
          p_address: string
          p_city: string
          p_country: string
          p_email: string
          p_lines: Json
          p_name: string
          p_notes: string
          p_shipping_method: string
        }
        Returns: Json
      }
      promote_admin: { Args: { p_email: string }; Returns: undefined }
      cancel_layby: {
        Args: { p_by: string; p_layby_id: string; p_reason: string }
        Returns: {
          accepted_at: string | null
          accepted_ip: string | null
          cancel_fee: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          completed_at: string | null
          email: string
          final_due_at: string
          id: string
          last_payment_at: string | null
          name: string
          opened_at: string
          order_id: string
          paid: number
          phone: string | null
          refund_amount: number | null
          refund_done_at: string | null
          refund_done_by: string | null
          status: string
          total: number
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "laybys"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      layby_add_payment: {
        Args: {
          p_amount: number
          p_kind?: string
          p_layby_id: string
          p_method: string
          p_payment_id?: string
          p_recorded_by?: string
        }
        Returns: {
          accepted_at: string | null
          accepted_ip: string | null
          cancel_fee: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          completed_at: string | null
          email: string
          final_due_at: string
          id: string
          last_payment_at: string | null
          name: string
          opened_at: string
          order_id: string
          paid: number
          phone: string | null
          refund_amount: number | null
          refund_done_at: string | null
          refund_done_by: string | null
          status: string
          total: number
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "laybys"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      open_layby_from_payment: { Args: { p_payment_id: string }; Returns: string }
      set_order_status: {
        Args: {
          p_courier?: string
          p_order_id: string
          p_status: Database["public"]["Enums"]["order_status"]
          p_tracking?: string
        }
        Returns: {
          address: string
          city: string
          country: string
          courier: string | null
          created_at: string
          due_at: string | null
          email: string
          full_name: string
          id: string
          notes: string | null
          shipping_cost: number
          shipping_method: string
          status: Database["public"]["Enums"]["order_status"]
          subtotal: number
          total: number
          tracking_number: string | null
          updated_at: string
          user_id: string | null
        }
      }
    }
    Enums: {
      app_role: "customer" | "admin"
      gender: "men" | "women" | "kids" | "unisex"
      order_status: "layby" | "reserved" | "preparing" | "shipped" | "delivered" | "cancelled"
      product_badge: "new" | "offer"
      push_platform: "web" | "ios" | "android"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["customer", "admin"],
      gender: ["men", "women", "kids", "unisex"],
      order_status: ["layby", "reserved", "preparing", "shipped", "delivered", "cancelled"],
      product_badge: ["new", "offer"],
      push_platform: ["web", "ios", "android"],
    },
  },
} as const
