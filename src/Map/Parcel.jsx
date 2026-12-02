import { Text, Tooltip } from "@radix-ui/themes";
import { InfoCircledIcon } from "@radix-ui/react-icons";
import moment from "moment";
import React, { useEffect, useState } from "react";
import { queryFeatures } from "@esri/arcgis-rest-feature-service";
import { Attribute, Category } from "../components/TableComponents";
import { useAuth } from "../contexts/AuthContext";
import { createOwnershipClient, isIdentifiedParcel } from "../lib/ownership.mjs";

// "Identified owner" for City staff, linking to the parcel in the Ownership tool (new window)
const IdentifiedOwner = ({ parcelId }) => {
  const { isCityEmployee, token } = useAuth();
  const [record, setRecord] = useState(undefined); // undefined = loading, null = not in the layer

  useEffect(() => {
    if (!isCityEmployee || !token || !parcelId) return;
    let cancelled = false;
    setRecord(undefined);
    const client = createOwnershipClient({
      queryFeaturesImpl: queryFeatures,
      getToken: token,
    });
    client
      .fetchParcelOwner(parcelId)
      .then((attrs) => !cancelled && setRecord(attrs))
      .catch(() => !cancelled && setRecord(null));
    return () => {
      cancelled = true;
    };
  }, [parcelId, token, isCityEmployee]);

  if (!isCityEmployee || record === null) return null;
  return (
    <Attribute
      label={
        <Tooltip content="The actual owner of this parcel, according to the City’s ownership data. Click through to see this owner's portfolio on the Ownership tool.">
          <span className="inline-flex cursor-help items-center gap-1">
            Identified owner <InfoCircledIcon />
          </span>
        </Tooltip>
      }
      value={
        record === undefined ? (
          "…"
        ) : (
          <a
            href={`/ownership?parcel=${encodeURIComponent(parcelId)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            {isIdentifiedParcel(record) ? record.entity_owner : "Not yet identified"} ↗
          </a>
        )
      }
    />
  );
};


const currency = (value) => {
  const num = parseInt(value);
  return Number.isNaN(num) ? null : `$${num.toLocaleString()}`;
};

const formatPair = (a, b, sep = " - ") => {
  const parts = [a, b].filter(
    (v) => v !== null && v !== undefined && String(v).trim() !== ""
  );
  return parts.length > 0 ? parts.join(sep) : null;
};

const Parcel = ({ parcel, loading }) => {

  if (!parcel) {
    return;
  }

  let { properties: props } = parcel;

  const stateZip = [props.taxpayer_state, props.taxpayer_zip_code]
    .filter((v) => v !== null && v !== undefined && String(v).trim() !== "")
    .join(" ");
  const taxpayerAddress =
    [props.taxpayer_address, props.taxpayer_city, stateZip]
      .filter((v) => v !== null && v !== undefined && String(v).trim() !== "")
      .join(", ") || null;

  return (
    <>
      <Category label="Ownership">
        <Attribute label="Taxpayer" value={props?.taxpayer_1} />
        <IdentifiedOwner parcelId={props?.parcel_id} />
        <Attribute label="Taxpayer (ext)" value={props?.taxpayer_2} />
        <Attribute label="Taxpayer address" value={taxpayerAddress} />
        <Attribute
          label="PRE %"
          value={props.pct_pre_claimed?.toLocaleString()}
        />
        <Attribute label="NEZ" value={props.nez} />
        <Attribute
          label="Sale date"
          value={props.sale_date ? moment(props.sale_date).format("LL") : null}
        />
        <Attribute
          label="Sale price"
          value={currency(props.amt_sale_price)}
        />
      </Category>

      <Category label="Usage & classification">
        {Object.entries({
          "Property Class": formatPair(props.property_class, props.property_class_description),
          "Property Use": formatPair(props.use_code, props.use_code_description),
          "Zoning": props.zoning_district,
          "Style": props.building_style,
          "Historic Designation": props.local_historic_district,
        }).map(([label, value], idx) => {
          return <Attribute key={label} label={label} value={value} odd={idx % 2 === 0} />;
        })}
      </Category>

      <Category label="Taxation">
        <Attribute
          label="Taxable status"
          value={props.tax_status_description}
        />
        <Attribute
          label="Taxable value"
          value={currency(props.amt_taxable_value)}
        />
        <Attribute
          label="Assessed value"
          value={currency(props.amt_assessed_value)}
        />
      </Category>
      <Category label="Dimensions">
        {Object.entries({
          "Total Acreage": props.total_acreage,
          "Total Square Footage": props.total_square_footage?.toLocaleString?.() ?? props.total_square_footage,
          "Depth x Frontage": formatPair(props.depth, props.frontage, " x ")
        }).map(([label, value]) => {
          return <Attribute key={label} label={label} value={value} />;
        })}
      </Category>

      <Category label="Legal description">
        <Text size="2" className={props.legal_description ? "text-gray-800 break-words" : "text-gray-400"}>
          {props.legal_description || "-"}
        </Text>
      </Category>
    </>
  );
};

export default Parcel;
