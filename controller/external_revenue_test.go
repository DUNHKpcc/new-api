package controller

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestNormalizeExternalRevenueRequestUsesMinorUnitsAndWhitelistedFields(t *testing.T) {
	record, err := normalizeExternalRevenueRequest(externalRevenueMutationRequest{
		Source:          " XIANQU ",
		ExternalOrderNo: " order-1001 ",
		AmountMinor:     "1205",
		Currency:        "cny",
		OccurredAt:      1_725_148_800,
		Note:            " private receipt ",
	}, 7, 1_725_148_900)
	assert.Nil(t, record)
	assert.EqualError(t, err, "unsupported external revenue source")

	record, err = normalizeExternalRevenueRequest(externalRevenueMutationRequest{
		Source:          " XIANyu ",
		ExternalOrderNo: " order-1001 ",
		AmountMinor:     "1205",
		Currency:        "cny",
		OccurredAt:      1_725_148_800,
		Note:            " private receipt ",
	}, 7, 1_725_148_900)
	require.NoError(t, err)
	require.NotNil(t, record)
	assert.Equal(t, int64(1205), record.AmountMinor)
	assert.Equal(t, "CNY", record.Currency)
	require.NotNil(t, record.ExternalOrderNo)
	assert.Equal(t, "order-1001", *record.ExternalOrderNo)
	assert.Equal(t, 7, record.CreatedBy)
	assert.Equal(t, "private receipt", record.Note)
}

func TestNormalizeExternalRevenueRequestRejectsInvalidReportingData(t *testing.T) {
	base := externalRevenueMutationRequest{
		Source:      "other",
		AmountMinor: "100",
		Currency:    "CNY",
		OccurredAt:  1_725_148_800,
	}

	_, err := normalizeExternalRevenueRequest(base, 1, 1_725_148_900)
	assert.EqualError(t, err, "source label is required for other revenue")

	base.SourceLabel = "offline"
	base.AmountMinor = "-1"
	_, err = normalizeExternalRevenueRequest(base, 1, 1_725_148_900)
	assert.EqualError(t, err, "amount must be a positive minor-unit integer within the supported range")
}

func TestNormalizeExternalRevenueImportItemsValidation(t *testing.T) {
	_, err := normalizeExternalRevenueImportItems(nil, 1, 1_725_148_900)
	assert.EqualError(t, err, "import items cannot be empty")

	records, err := normalizeExternalRevenueImportItems([]externalRevenueMutationRequest{
		{
			Source:          "alipay",
			ExternalOrderNo: "47955092464242037741930",
			AmountMinor:     "16900",
			Currency:        "cny",
			OccurredAt:      1_725_148_800,
			Note:            "收钱码收款",
		},
	}, 9, 1_725_148_900)
	require.NoError(t, err)
	require.Len(t, records, 1)
	assert.Equal(t, "alipay", records[0].Source)
	assert.Equal(t, "CNY", records[0].Currency)
	require.NotNil(t, records[0].ExternalOrderNo)
	assert.Equal(t, "47955092464242037741930", *records[0].ExternalOrderNo)

	_, err = normalizeExternalRevenueImportItems([]externalRevenueMutationRequest{
		{
			Source:      "alipay",
			AmountMinor: "100",
			Currency:    "CNY",
			OccurredAt:  1_725_148_800,
		},
		{
			Source:      "alipay",
			AmountMinor: "0",
			Currency:    "CNY",
			OccurredAt:  1_725_148_800,
		},
	}, 9, 1_725_148_900)
	assert.EqualError(t, err, "row 2: amount must be a positive minor-unit integer within the supported range")
}
