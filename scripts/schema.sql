IF OBJECT_ID(N'dbo.invoices', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.invoices (
    id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_invoices PRIMARY KEY,
    brand NVARCHAR(30) NOT NULL,
    company NVARCHAR(255) NULL,
    tax_id NVARCHAR(20) NULL,
    invoice_no NVARCHAR(80) NULL,
    invoice_date DATE NULL,
    net_amount DECIMAL(18, 2) NULL,
    vat_amount DECIMAL(18, 2) NULL,
    source_filename NVARCHAR(255) NULL,
    created_at DATETIME2(7) NOT NULL CONSTRAINT DF_invoices_created_at DEFAULT SYSUTCDATETIME(),
    customer_name NVARCHAR(255) NULL,
    status INT NOT NULL CONSTRAINT DF_invoices_status DEFAULT 1,
    parse_method NVARCHAR(20) NULL,
    page_number INT NULL,
    raw_text NVARCHAR(MAX) NULL,
    confidence DECIMAL(5, 2) NOT NULL CONSTRAINT DF_invoices_confidence DEFAULT 0
  );
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'idx_invoices_brand' AND object_id = OBJECT_ID(N'dbo.invoices'))
BEGIN
  CREATE INDEX idx_invoices_brand ON dbo.invoices (brand);
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'idx_invoices_invoice_no' AND object_id = OBJECT_ID(N'dbo.invoices'))
BEGIN
  CREATE INDEX idx_invoices_invoice_no ON dbo.invoices (invoice_no);
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'idx_invoices_created_at' AND object_id = OBJECT_ID(N'dbo.invoices'))
BEGIN
  CREATE INDEX idx_invoices_created_at ON dbo.invoices (created_at);
END;
