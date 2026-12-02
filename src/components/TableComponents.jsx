import { DataList, Flex, Text, Separator, Box, Button } from "@radix-ui/themes";
import * as Collapsible from "@radix-ui/react-collapsible";
import React, { useState } from "react";
import { CaretDownIcon, CaretRightIcon } from "@radix-ui/react-icons";

const isEmptyValue = (value) => {
  if (value === null || value === undefined) return true;
  if (typeof value === "string" && value.trim() === "") return true;
  return false;
};

export const Attribute = ({ label, value, odd }) => {
  const empty = isEmptyValue(value);
  return (
    <DataList.Item align={"start"} className="py-1 md:py-0.5">
      <DataList.Label className="font-normal text-xs text-gray-500 min-w-[104px]">
        {label}
      </DataList.Label>
      <DataList.Value className="min-w-0 break-words">
        <Text
          size={"2"}
          weight={"normal"}
          className={
            empty
              ? "text-gray-400"
              : "dark:text-slate-100 text-gray-800 break-words"
          }
        >
          {empty ? "-" : value}
        </Text>
      </DataList.Value>
    </DataList.Item>
  );
};

export const Category = ({ label, startOpen = true, children = [] }) => {
  let [open, setOpen] = useState(startOpen);

  return (
    <Collapsible.Root open={open} onOpenChange={setOpen} className="w-full">
      <Flex direction="column" gap="0">
        <Collapsible.Trigger asChild>
          <button
            type="button"
            className="w-full py-1.5 md:py-1 text-left cursor-pointer hover:opacity-80 active:opacity-70"
          >
            <Flex className="w-full" align={"center"} justify={"between"}>
              <Text
                size={"2"}
                weight={"bold"}
                className="dark:text-slate-300 text-gray-500"
              >
                {label}
              </Text>
              {open ? <CaretDownIcon /> : <CaretRightIcon />}
            </Flex>
          </button>
        </Collapsible.Trigger>
        <Separator size="4" mb={"1"} />

        <Collapsible.Content>
          <DataList.Root size={"1"}>{children}</DataList.Root>
        </Collapsible.Content>
      </Flex>
    </Collapsible.Root>
  );
};
